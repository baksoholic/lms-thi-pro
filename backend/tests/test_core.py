"""Standalone unit and ASGI API tests for LMS THI backend (no live MongoDB required)."""
import copy
import gzip
import io
import os
import re
import sys
from pathlib import Path

import httpx
import pytest
from bson import json_util
from fastapi import UploadFile

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "lms_thi_test")
os.environ.setdefault("CORS_ORIGINS", "https://belajar.thi.web.id, http://localhost:3000")

from email_guard import _assert_safe_email  # noqa: E402
from lib import auth as auth_lib  # noqa: E402
from lib import bootstrap as bootstrap_lib  # noqa: E402
from models.schemas import new_id, now_utc  # noqa: E402
from routers import admin as admin_router  # noqa: E402
from routers import auth as auth_router  # noqa: E402
from routers import learning as learning_router  # noqa: E402
from routers import settings as settings_router  # noqa: E402
from routers import superadmin as superadmin_router  # noqa: E402
import server  # noqa: E402
from services import hrms_sso, integration_config, progress  # noqa: E402
import storage  # noqa: E402


class _InsertResult:
    def __init__(self, upserted_id=None):
        self.upserted_id = upserted_id


class _DeleteResult:
    def __init__(self, deleted_count: int):
        self.deleted_count = deleted_count


class _Cursor:
    def __init__(self, docs: list[dict]):
        self._docs = docs

    def sort(self, key, direction=1):
        if isinstance(key, list):
            for k, d in reversed(key):
                self._docs.sort(key=lambda x: str(x.get(k, "")), reverse=(d < 0))
        else:
            self._docs.sort(key=lambda x: str(x.get(key, "")), reverse=(direction < 0))
        return self

    async def to_list(self, length=None):
        if length is None:
            return [copy.deepcopy(d) for d in self._docs]
        return [copy.deepcopy(d) for d in self._docs[:length]]

    def __aiter__(self):
        self._iter = iter([copy.deepcopy(d) for d in self._docs])
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration


def _match(doc: dict, flt: dict) -> bool:
    for k, v in flt.items():
        if k == "$or":
            if not any(_match(doc, sub) for sub in v):
                return False
            continue
        val = doc.get(k)
        if isinstance(v, dict):
            if "$ne" in v and val == v["$ne"]:
                return False
            if "$in" in v and val not in v["$in"]:
                return False
            if "$gte" in v and (val is None or val < v["$gte"]):
                return False
            if "$regex" in v:
                flags = re.I if "i" in v.get("$options", "") else 0
                if not re.search(v["$regex"], str(val or ""), flags):
                    return False
        else:
            if val != v:
                return False
    return True


def _project(doc: dict, proj: dict | None) -> dict:
    out = copy.deepcopy(doc)
    if not proj:
        return out
    for k, keep in proj.items():
        if not keep:
            out.pop(k, None)
    return out


class FakeCollection:
    def __init__(self, fail_next_insert_many: bool = False):
        self.docs: list[dict] = []
        self.fail_next_insert_many = fail_next_insert_many

    async def find_one(self, flt: dict, proj: dict | None = None):
        for d in self.docs:
            if _match(d, flt):
                return _project(d, proj)
        return None

    async def find_one_and_delete(self, flt: dict):
        for idx, d in enumerate(self.docs):
            if _match(d, flt):
                return copy.deepcopy(self.docs.pop(idx))
        return None

    def find(self, flt: dict | None = None, proj: dict | None = None):
        matched = [_project(d, proj) for d in self.docs if _match(d, flt or {})]
        return _Cursor(matched)

    async def insert_one(self, doc: dict):
        self.docs.append(copy.deepcopy(doc))
        return _InsertResult()

    async def insert_many(self, docs: list[dict]):
        if self.fail_next_insert_many:
            self.fail_next_insert_many = False
            raise RuntimeError("simulated insert failure")
        for d in docs:
            self.docs.append(copy.deepcopy(d))

    async def update_one(self, flt: dict, update: dict, upsert: bool = False):
        for d in self.docs:
            if _match(d, flt):
                if "$set" in update:
                    d.update(copy.deepcopy(update["$set"]))
                if "$unset" in update:
                    for k in update["$unset"]:
                        d.pop(k, None)
                return _InsertResult()
        if upsert:
            new_doc = copy.deepcopy(flt)
            if "$set" in update:
                new_doc.update(copy.deepcopy(update["$set"]))
            if "$setOnInsert" in update:
                new_doc.update(copy.deepcopy(update["$setOnInsert"]))
            self.docs.append(new_doc)
            return _InsertResult(upserted_id="upserted")
        return _InsertResult()

    async def delete_one(self, flt: dict):
        for idx, d in enumerate(self.docs):
            if _match(d, flt):
                self.docs.pop(idx)
                return _DeleteResult(1)
        return _DeleteResult(0)

    async def delete_many(self, flt: dict):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not _match(d, flt)]
        return _DeleteResult(before - len(self.docs))

    async def count_documents(self, flt: dict):
        return sum(1 for d in self.docs if _match(d, flt))

    async def create_indexes(self, _models):
        return []


class FakeDB:
    def __init__(self):
        self.name = "lms_thi_test"
        self._cols: dict[str, FakeCollection] = {}

    def __getattr__(self, name: str) -> FakeCollection:
        return self[name]

    def __getitem__(self, name: str) -> FakeCollection:
        if name not in self._cols:
            self._cols[name] = FakeCollection()
        return self._cols[name]

    async def list_collection_names(self) -> list[str]:
        return list(self._cols.keys())


@pytest.fixture
def fake_db(monkeypatch):
    fdb = FakeDB()
    for mod in (
        auth_lib,
        bootstrap_lib,
        auth_router,
        superadmin_router,
        admin_router,
        learning_router,
        settings_router,
        progress,
        hrms_sso,
        integration_config,
    ):
        monkeypatch.setattr(mod, "db", fdb)
    monkeypatch.setattr(superadmin_router, "ensure_indexes", lambda: _noop_async())
    monkeypatch.setattr(superadmin_router, "run_migrations_and_bootstrap", lambda: _noop_async())
    return fdb


async def _noop_async():
    return None


def test_cors_origins_parsing(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", " https://belajar.thi.web.id/ , http://localhost:3000 ")
    assert server._cors_origins() == ["https://belajar.thi.web.id", "http://localhost:3000"]


def test_storage_path_traversal_blocked(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "LOCAL_DIR", tmp_path.resolve())
    with pytest.raises(ValueError):
        storage.put_object("../escape.txt", b"bad", "text/plain")
    res = storage.put_object("lms-thi/test/ok.txt", b"hello", "text/plain")
    assert res["storage"] == "local"
    data, ctype = storage.get_object("lms-thi/test/ok.txt")
    assert data == b"hello"
    assert ctype == "text/plain"


async def test_read_upload_limited():
    empty = UploadFile(filename="empty.pdf", file=io.BytesIO(b""))
    with pytest.raises(Exception) as exc_empty:
        await storage.read_upload_limited(empty, 10, "Kosong", "Terlalu besar")
    assert getattr(exc_empty.value, "status_code", None) == 400

    big = UploadFile(filename="big.pdf", file=io.BytesIO(b"x" * 1024))
    with pytest.raises(Exception) as exc_big:
        await storage.read_upload_limited(big, 100, "Kosong", "Terlalu besar")
    assert getattr(exc_big.value, "status_code", None) == 413

    ok = UploadFile(filename="ok.pdf", file=io.BytesIO(b"abc"))
    assert await storage.read_upload_limited(ok, 100, "Kosong", "Terlalu besar") == b"abc"


def test_course_matches_user():
    course_all = {"units": ["SDIT", "SMPIT"], "target_positions": []}
    course_tu = {"units": ["SDIT"], "target_positions": ["Staff Tata Usaha"]}
    user_guru = {"unit": "SDIT", "position": "Guru Kelas 4"}
    user_tu = {"unit": "SDIT", "position": "Staff Tata Usaha Senior"}

    assert progress.course_matches_user(course_all, user_guru) is True
    assert progress.course_matches_user(course_tu, user_guru) is False
    assert progress.course_matches_user(course_tu, user_tu) is True
    assert progress.course_matches_user(course_tu, {"unit": "SMAIT", "position": "Staff Tata Usaha"}) is False


def test_parse_backup_validation():
    payload = {
        "format": superadmin_router.BACKUP_FORMAT,
        "version": 1,
        "collections": {
            "courses": [{"id": "c1", "title": "Kursus"}],
            "sessions": [{"token_hash": "ignored"}],
        },
    }
    raw = gzip.compress(json_util.dumps(payload).encode("utf-8"))
    parsed = superadmin_router._parse_backup(raw)
    assert "courses" in parsed["collections"]

    bad_payload = {
        "format": superadmin_router.BACKUP_FORMAT,
        "version": 1,
        "collections": {"system.users": []},
    }
    with pytest.raises(ValueError):
        superadmin_router._parse_backup(json_util.dumps(bad_payload).encode("utf-8"))


def test_email_guard_blocks_unsafe_html():
    with pytest.raises(ValueError):
        _assert_safe_email("Test", '<a href="http://insecure.example.com">link</a>')
    with pytest.raises(ValueError):
        _assert_safe_email("Test", '<a href="https://bit.ly/abc">link</a>')
    with pytest.raises(ValueError):
        _assert_safe_email("Test", "<form><input /></form>")
    _assert_safe_email("Pengingat", '<p>Halo</p><a href="https://belajar.thi.web.id/dashboard">Buka</a>')


async def test_hrms_provision_preserves_role(fake_db):
    claims = {
        "employee_id": "THI-001",
        "full_name": "Budi",
        "email": "budi@thi.sch.id",
        "unit": "SDIT",
        "position": "Guru",
        "role": "guru",
        "is_active": True,
    }
    created = await hrms_sso.provision_user(claims)
    assert created["role"] == "guru"

    await fake_db.users.update_one({"id": created["id"]}, {"$set": {"role": "fasilitator"}})
    claims_later = {**claims, "full_name": "Budi, M.Pd.", "role": "guru"}
    updated = await hrms_sso.provision_user(claims_later)
    assert updated["role"] == "fasilitator"
    assert updated["full_name"] == "Budi, M.Pd."


async def test_auth_rbac_and_backup_restore_api(fake_db, monkeypatch):
    sa_id = new_id()
    guru_id = new_id()
    await fake_db.users.insert_one({
        "id": sa_id,
        "employee_id": "THI-SA-1",
        "full_name": "Super Admin",
        "email": "sa@thi.sch.id",
        "unit": "SDIT",
        "position": "Super Admin",
        "role": "superadmin",
        "is_active": True,
        "password_hash": auth_lib.hash_password("Rahasia123!"),
        "created_at": now_utc(),
    })
    await fake_db.users.insert_one({
        "id": guru_id,
        "employee_id": "THI-G-1",
        "full_name": "Guru Satu",
        "email": "guru@thi.sch.id",
        "unit": "SDIT",
        "position": "Guru",
        "role": "guru",
        "is_active": True,
        "password_hash": auth_lib.hash_password("GuruPass123!"),
        "created_at": now_utc(),
    })
    await fake_db.courses.insert_one({"id": "c1", "title": "Kursus Awal", "units": ["SDIT"], "is_active": True})

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="https://test") as client:
        # Unauthenticated check
        assert (await client.get("/api/auth/me")).status_code == 401

        # Guru cannot access superadmin backup
        r_guru = await client.post("/api/auth/login", json={"email": "guru@thi.sch.id", "password": "GuruPass123!"})
        assert r_guru.status_code == 200
        assert (await client.get("/api/admin/database/backup")).status_code == 403

        # Superadmin login + backup download excludes sessions
        r_sa = await client.post("/api/auth/login", json={"email": "sa@thi.sch.id", "password": "Rahasia123!"})
        assert r_sa.status_code == 200
        assert r_sa.json()["has_password"] is True
        assert "password_hash" not in r_sa.json()

        r_bak = await client.get("/api/admin/database/backup")
        assert r_bak.status_code == 200
        bak_data = json_util.loads(gzip.decompress(r_bak.content).decode("utf-8"))
        assert "sessions" not in bak_data["collections"]
        assert len(bak_data["collections"]["courses"]) == 1

        # Restore rollback when insert_many fails mid-way
        fake_db["courses"].fail_next_insert_many = True
        r_fail = await client.post(
            "/api/admin/database/restore",
            files={"file": ("backup.json.gz", r_bak.content, "application/gzip")},
        )
        assert r_fail.status_code == 400
        # Original course is preserved by rollback
        assert await fake_db.courses.count_documents({}) == 1

        # Restore succeeds when DB is healthy
        r_ok = await client.post(
            "/api/admin/database/restore",
            files={"file": ("backup.json.gz", r_bak.content, "application/gzip")},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["ok"] is True

        # Google Drive submission download proxy
        await fake_db.submissions.insert_one({
            "id": "sub-drive-1",
            "user_id": guru_id,
            "course_id": "c1",
            "module_id": "m1",
            "storage_path": None,
            "file": {
                "filename": "tugas.pdf",
                "content_type": "application/pdf",
                "size": 9,
                "storage": "google_drive",
                "drive_file_id": "drv-123",
                "drive_link": "https://drive.google.com/file/d/drv-123/view",
            },
        })

        async def _fake_dl(file_id: str):
            assert file_id == "drv-123"
            return b"%PDF-1.4\n", "application/pdf"

        monkeypatch.setattr(learning_router, "download_from_drive", _fake_dl)
        r_file = await client.get("/api/submissions/sub-drive-1/file")
        assert r_file.status_code == 200
        assert r_file.content == b"%PDF-1.4\n"

        # Default branding returns THI Learning Ecosystem
        r_brand = await client.get("/api/branding")
        assert r_brand.status_code == 200
        assert r_brand.json()["app_name"] == "THI Learning Ecosystem"
        assert r_brand.json()["institution_name"] == "YPI Tunas Harapan Ilahi"

        # Legacy DB settings 'LMS THI' are migrated once to 'THI Learning Ecosystem'
        await fake_db.settings.insert_one({
            "key": "certificate",
            "app_name": "LMS THI",
            "app_subtitle": "Learning Excellence",
        })
        await bootstrap_lib.migrate_legacy_branding()
        r_brand2 = await client.get("/api/branding")
        assert r_brand2.status_code == 200
        assert r_brand2.json()["app_name"] == "THI Learning Ecosystem"
        assert r_brand2.json()["app_subtitle"] == "YPI Tunas Harapan Ilahi"
