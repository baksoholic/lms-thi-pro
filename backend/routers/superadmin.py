"""Super Admin endpoints: User Activity Logs & MongoDB Backup/Restore."""
import gzip
import hashlib
import logging
import re
from typing import Optional

from bson import json_util
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from lib.auth import SESSION_COOKIE, require_superadmin
from lib.db import db, ensure_indexes
from models.schemas import ActivityLogsPage, DatabaseRestoreOut, DatabaseStatsOut, now_utc
from services.integration_config import load_integration_config
from services.progress import log_activity

router = APIRouter(prefix="/admin", tags=["superadmin"])
logger = logging.getLogger(__name__)

BACKUP_FORMAT = "lms-thi-mongo-backup"
MAX_RESTORE_BYTES = 50 * 1024 * 1024


@router.get("/logs", response_model=ActivityLogsPage)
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


@router.get("/database/stats", response_model=DatabaseStatsOut)
async def database_stats(_: dict = Depends(require_superadmin)):
    names = sorted(n for n in await db.list_collection_names() if not n.startswith("system."))
    cols = []
    total = 0
    for name in names:
        cnt = await db[name].count_documents({})
        cols.append({"name": name, "count": cnt})
        total += cnt
    return {"db_name": db.name, "total_documents": total, "collections": cols}


@router.get("/database/backup")
async def download_database_backup(admin: dict = Depends(require_superadmin)):
    names = sorted(n for n in await db.list_collection_names() if not n.startswith("system."))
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
    return data


@router.post("/database/restore", response_model=DatabaseRestoreOut)
async def restore_database_backup(
    request: Request,
    file: UploadFile = File(...),
    admin: dict = Depends(require_superadmin),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Berkas backup kosong")
    if len(raw) > MAX_RESTORE_BYTES:
        raise HTTPException(413, "Ukuran berkas backup maksimal 50 MB")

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

    collections: dict = data["collections"]
    restored_cols = 0
    restored_docs = 0

    for name, docs in collections.items():
        if not isinstance(name, str) or name.startswith("system.") or not isinstance(docs, list):
            continue
        await db[name].delete_many({})
        if docs:
            await db[name].insert_many(docs)
            restored_docs += len(docs)
        restored_cols += 1

    if cur_session:
        await db.sessions.update_one(
            {"token_hash": cur_session["token_hash"]},
            {"$setOnInsert": {k: v for k, v in cur_session.items() if k != "_id"}},
            upsert=True,
        )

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
