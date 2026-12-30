"""Super Admin endpoints: User Activity Logs & MongoDB Backup/Restore."""
import gzip
import hashlib
import logging
import re
from typing import Optional

from bson import json_util
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from lib.auth import SESSION_COOKIE, current_user, require_superadmin
from lib.bootstrap import ensure_default_units, run_migrations_and_bootstrap
from lib.db import db, ensure_indexes
from models.schemas import ActivityLogsPage, DatabaseRestoreOut, DatabaseStatsOut, UnitIn, UnitItem, new_id, now_utc
from services.integration_config import load_integration_config
from services.progress import log_activity
from storage import read_upload_limited

router = APIRouter(tags=["superadmin"])
logger = logging.getLogger(__name__)

BACKUP_FORMAT = "lms-thi-mongo-backup"
MAX_RESTORE_BYTES = 50 * 1024 * 1024
UNIT_CODE_RE = re.compile(r"^[A-Z0-9_-]{2,32}$")
EPHEMERAL_COLLECTIONS = frozenset({"sessions", "oauth_states", "mock_codes", "user_presence"})
RESTORABLE_COLLECTIONS = frozenset({
    "users",
    "hrms_directory",
    "courses",
    "units",
    "module_progress",
    "submissions",
    "quiz_attempts",
    "final_attempts",
    "certificates",
    "offline_trainings",
    "activities",
    "settings",
    "reminder_log",
    "reminder_runs",
    "cron_runs",
})


DEFAULT_POSITIONS = [
    "Guru",
    "Kepala Sekolah",
    "Wakil Kepala Sekolah",
    "Staff Tata Usaha",
    "Staff Keuangan",
    "Bendahara Unit",
]


@router.get("/positions", response_model=list[str])
async def list_positions(_: dict = Depends(current_user)):
    """Return distinct participant positions from DB merged with common school/foundation positions."""
    raw = await db.users.distinct("position", {"is_active": True})
    seen: dict[str, str] = {}
    for p in [*DEFAULT_POSITIONS, *raw]:
        clean = str(p or "").strip()
        if clean and clean.lower() not in seen:
            seen[clean.lower()] = clean
    return sorted(seen.values(), key=str.lower)


@router.get("/units", response_model=list[UnitItem])
async def list_active_units(_: dict = Depends(current_user)):
    await ensure_default_units()
    return await db.units.find({"is_active": True}, {"_id": 0}).sort([("order", 1), ("code", 1)]).to_list(200)


@router.get("/admin/units", response_model=list[UnitItem])
async def list_all_units(_: dict = Depends(require_superadmin)):
    await ensure_default_units()
    return await db.units.find({}, {"_id": 0}).sort([("order", 1), ("code", 1)]).to_list(200)


@router.post("/admin/units", response_model=UnitItem, status_code=201)
async def create_unit(body: UnitIn, admin: dict = Depends(require_superadmin)):
    await ensure_default_units()
    code = body.code.strip().upper()
    if not UNIT_CODE_RE.match(code):
        raise HTTPException(422, "Kode unit harus 2–32 karakter (huruf kapital, angka, - atau _)")
    if await db.units.find_one({"code": code}):
        raise HTTPException(409, f"Kode unit {code} sudah terdaftar")
    doc = {
        "id": new_id(),
        "code": code,
        "name": body.name.strip(),
        "is_active": body.is_active,
        "order": body.order,
        "created_at": now_utc(),
    }
    await db.units.insert_one(doc.copy())
    await log_activity(admin["id"], "module", f"Menambahkan master unit {code} ({doc['name']})")
    return UnitItem(**doc)


@router.put("/admin/units/{unit_id}", response_model=UnitItem)
async def update_unit(unit_id: str, body: UnitIn, admin: dict = Depends(require_superadmin)):
    existing = await db.units.find_one({"id": unit_id}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Unit tidak ditemukan")
    new_code = body.code.strip().upper()
    if not UNIT_CODE_RE.match(new_code):
        raise HTTPException(422, "Kode unit harus 2–32 karakter (huruf kapital, angka, - atau _)")
    old_code = existing["code"]
    if new_code != old_code and await db.units.find_one({"code": new_code, "id": {"$ne": unit_id}}):
        raise HTTPException(409, f"Kode unit {new_code} sudah digunakan")

    upd = {
        "code": new_code,
        "name": body.name.strip(),
        "is_active": body.is_active,
        "order": body.order,
        "updated_at": now_utc(),
    }
    await db.units.update_one({"id": unit_id}, {"$set": upd})
    if new_code != old_code:
        await db.users.update_many({"unit": old_code}, {"$set": {"unit": new_code}})
        await db.hrms_directory.update_many({"unit": old_code}, {"$set": {"unit": new_code}})
        await db.certificates.update_many({"unit": old_code}, {"$set": {"unit": new_code}})
        await db.courses.update_many({"units": old_code}, {"$set": {"units.$[el]": new_code}}, array_filters=[{"el": old_code}])
    await log_activity(admin["id"], "module", f"Memperbarui master unit {old_code} -> {new_code}")
    return UnitItem(**{**existing, **upd})


@router.delete("/admin/units/{unit_id}")
async def delete_unit(unit_id: str, admin: dict = Depends(require_superadmin)):
    existing = await db.units.find_one({"id": unit_id}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Unit tidak ditemukan")
    code = existing["code"]
    used_users = await db.users.count_documents({"unit": code})
    used_courses = await db.courses.count_documents({"units": code})
    if used_users > 0 or used_courses > 0:
        raise HTTPException(
            400,
            f"Unit {code} masih digunakan oleh {used_users} pengguna dan {used_courses} kursus. Nonaktifkan saja jika tidak dipakai lagi.",
        )
    await db.units.delete_one({"id": unit_id})
    await log_activity(admin["id"], "module", f"Menghapus master unit {code}")
    return {"ok": True}


@router.get("/admin/logs", response_model=ActivityLogsPage)
async def list_activity_logs(
    kind: Optional[str] = None,
    unit: Optional[str] = None,
    user_id: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    _: dict = Depends(require_superadmin),
):
    flt: dict = {}
    if kind:
        flt["kind"] = kind
    if user_id:
        flt["user_id"] = user_id

    docs = await db.activities.find(flt, {"_id": 0}).sort("at", -1).to_list(2000)
    uid_set = list({d["user_id"] for d in docs if d.get("user_id")})
    users = {
        u["id"]: u
        async for u in db.users.find({"id": {"$in": uid_set}}, {"_id": 0, "password_hash": 0})
    }

    pattern = re.compile(re.escape(q.strip()), re.I) if q and q.strip() else None
    items = []
    for d in docs:
        u = users.get(d.get("user_id", ""), {})
        if unit and u.get("unit") != unit:
            continue
        row = {
            "id": d.get("id", ""),
            "user_id": d.get("user_id", ""),
            "user_name": u.get("full_name", "Sistem / Terhapus"),
            "employee_id": u.get("employee_id", "-"),
            "unit": u.get("unit", "-"),
            "role": u.get("role", "-"),
            "email": u.get("email", "-"),
            "kind": d.get("kind", "module"),
            "text": d.get("text", ""),
            "at": d.get("at", now_utc()),
        }
        if pattern and not (
            pattern.search(row["user_name"])
            or pattern.search(row["employee_id"])
            or pattern.search(row["email"])
            or pattern.search(row["text"])
        ):
            continue
        items.append(row)

    total = len(items)
    return {"items": items[:limit], "total": total}


@router.get("/admin/database/stats", response_model=DatabaseStatsOut)
async def database_stats(_: dict = Depends(require_superadmin)):
    names = sorted(n for n in await db.list_collection_names() if not n.startswith("system."))
    cols = []
    total = 0
    for name in names:
        cnt = await db[name].count_documents({})
        cols.append({"name": name, "count": cnt})
        total += cnt
    return {"db_name": db.name, "total_documents": total, "collections": cols}


@router.get("/admin/database/backup")
async def download_database_backup(admin: dict = Depends(require_superadmin)):
    names = sorted(
        n for n in await db.list_collection_names()
        if not n.startswith("system.") and n not in EPHEMERAL_COLLECTIONS
    )
    collections: dict[str, list] = {}
    for name in names:
        collections[name] = await db[name].find({}).to_list(None)

    now = now_utc()
    payload = {
        "format": BACKUP_FORMAT,
        "version": 1,
        "db_name": db.name,
        "created_at": now.isoformat(),
        "created_by": admin["email"],
        "collections": collections,
    }
    raw_bytes = await run_in_threadpool(lambda: gzip.compress(json_util.dumps(payload).encode("utf-8")))
    await log_activity(admin["id"], "security", f"Mengunduh backup database ({len(names)} koleksi)")
    fname = f"lms-thi-backup-{now:%Y%m%d-%H%M%S}.json.gz"
    return Response(
        content=raw_bytes,
        media_type="application/gzip",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


def _parse_backup(raw: bytes) -> dict:
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    data = json_util.loads(raw.decode("utf-8"))
    if not isinstance(data, dict) or data.get("format") != BACKUP_FORMAT or not isinstance(data.get("collections"), dict):
        raise ValueError("Format berkas backup LMS THI tidak valid")
    for name, docs in data["collections"].items():
        if not isinstance(name, str) or name not in RESTORABLE_COLLECTIONS:
            if name in EPHEMERAL_COLLECTIONS:
                continue
            raise ValueError(f"Koleksi tidak diizinkan dalam berkas backup: {name!r}")
        if not isinstance(docs, list) or not all(isinstance(d, dict) for d in docs):
            raise ValueError(f"Struktur dokumen pada koleksi {name!r} tidak valid")
    return data


@router.post("/admin/database/restore", response_model=DatabaseRestoreOut)
async def restore_database_backup(
    request: Request,
    file: UploadFile = File(...),
    admin: dict = Depends(require_superadmin),
):
    raw = await read_upload_limited(
        file,
        MAX_RESTORE_BYTES,
        "Berkas backup kosong",
        "Ukuran berkas backup maksimal 50 MB",
    )

    try:
        data = await run_in_threadpool(_parse_backup, raw)
    except Exception as exc:
        raise HTTPException(400, f"Berkas backup tidak dapat dibaca: {exc}")

    # Preserve current superadmin's active session so restore does not log them out
    cur_token = request.cookies.get(SESSION_COOKIE)
    cur_session = None
    if cur_token:
        cur_hash = hashlib.sha256(cur_token.encode()).hexdigest()
        cur_session = await db.sessions.find_one({"token_hash": cur_hash})

    collections: dict = {
        name: docs for name, docs in data["collections"].items()
        if name in RESTORABLE_COLLECTIONS
    }
    if not collections:
        raise HTTPException(400, "Tidak ada koleksi valid untuk dipulihkan dalam berkas backup")

    snapshots: dict[str, list[dict]] = {}
    for name in collections:
        snapshots[name] = await db[name].find({}).to_list(None)

    restored_cols = 0
    restored_docs = 0
    try:
        for name, docs in collections.items():
            await db[name].delete_many({})
            if docs:
                await db[name].insert_many(docs)
                restored_docs += len(docs)
            restored_cols += 1
    except Exception as exc:
        logger.error("Restore failed mid-way, rolling back collections: %s", exc)
        for name, prev_docs in snapshots.items():
            await db[name].delete_many({})
            if prev_docs:
                await db[name].insert_many(prev_docs)
        raise HTTPException(400, f"Restore gagal dan data dikembalikan ke kondisi sebelumnya: {exc}")

    if cur_session:
        await db.sessions.update_one(
            {"token_hash": cur_session["token_hash"]},
            {"$setOnInsert": {k: v for k, v in cur_session.items() if k != "_id"}},
            upsert=True,
        )

    await run_migrations_and_bootstrap()
    await ensure_indexes()
    await load_integration_config()
    await log_activity(
        admin["id"],
        "security",
        f"Melakukan restore database ({restored_cols} koleksi, {restored_docs} dokumen)",
    )
    return {
        "ok": True,
        "collections_restored": restored_cols,
        "documents_restored": restored_docs,
        "backup_created_at": str(data.get("created_at") or ""),
    }
