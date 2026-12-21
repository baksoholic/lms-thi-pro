"""Automatic & manual sync of completed LMS training certificates to HRMS THI."""
import logging
import os

import httpx

from lib.db import db
from models.schemas import now_utc
from services.integration_config import get_setting

logger = logging.getLogger(__name__)


def hrms_sync_url() -> str:
    explicit = get_setting("HRMS_TRAINING_SYNC_URL")
    if explicit:
        return explicit
    base = get_setting("HRMS_SSO_URL").rstrip("/")
    return f"{base}/api/integrations/lms/trainings" if base else ""


def hrms_sync_configured() -> bool:
    return bool(hrms_sync_url() and get_setting("HRMS_SYNC_SECRET"))


def _public_origin() -> str:
    return (os.environ.get("PUBLIC_BASE_URL") or "").strip().rstrip("/")


async def sync_certificate_to_hrms(cert: dict) -> dict:
    """Push a completed online/offline certificate record to HRMS employee training history."""
    url = hrms_sync_url()
    secret = get_setting("HRMS_SYNC_SECRET")
    if not url or not secret:
        await db.certificates.update_one(
            {"serial": cert["serial"]},
            {"$set": {"hrms_sync_status": "skipped", "hrms_sync_error": "Sinkronisasi HRMS belum dikonfigurasi"}},
        )
        return {"ok": False, "status": "skipped", "message": "Sinkronisasi HRMS belum dikonfigurasi"}

    user = await db.users.find_one({"id": cert["user_id"]}, {"_id": 0, "email": 1}) or {}
    origin = _public_origin()
    verify_url = f"{origin}/verify/{cert['serial']}" if origin else f"/verify/{cert['serial']}"
    issued_at = cert["issued_at"]
    issued_iso = issued_at.isoformat() if hasattr(issued_at, "isoformat") else str(issued_at)

    payload = {
        "serial": cert["serial"],
        "employee_id": cert["employee_id"],
        "email": user.get("email", ""),
        "user_name": cert["user_name"],
        "unit": cert["unit"],
        "title": cert["course_title"],
        "source": cert.get("source", "online"),
        "score": cert.get("score"),
        "duration_hours": cert.get("duration_hours"),
        "instructor": cert.get("instructor"),
        "training_date": cert.get("training_date"),
        "issued_at": issued_iso,
        "verify_url": verify_url,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {secret}", "X-LMS-Secret": secret},
                json=payload,
            )
        if 200 <= resp.status_code < 300:
            now = now_utc()
            await db.certificates.update_one(
                {"serial": cert["serial"]},
                {"$set": {"hrms_sync_status": "synced", "hrms_synced_at": now, "hrms_sync_error": None}},
            )
            return {"ok": True, "status": "synced", "message": "Terkirim ke Riwayat Pelatihan HRMS"}
        err = f"HTTP {resp.status_code}: {resp.text[:160]}"
    except Exception as exc:
        err = f"{type(exc).__name__}: {exc}"

    logger.warning("HRMS training sync failed for %s: %s", cert["serial"], err)
    await db.certificates.update_one(
        {"serial": cert["serial"]},
        {"$set": {"hrms_sync_status": "failed", "hrms_sync_error": err[:240]}},
    )
    return {"ok": False, "status": "failed", "message": err[:240]}
