import hmac
import logging
import os
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Request, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from emailer import email_mode
from lib.auth import current_user, require_admin
from lib.db import db
from models.schemas import BrandingOut, CertificateSettings, CertificateSettingsIn, ReminderPreview, ReminderRunOut, now_utc
from services.certificate_pdf import render_certificate
from services.reminders import pending_reminders, run_reminders, target_date
from storage import APP_NAME, get_object, put_object, read_upload_limited, sanitize_download_filename, validate_magic_bytes

router = APIRouter(tags=["settings"])
logger = logging.getLogger(__name__)

DEFAULT_SETTINGS = {
    "signer_name": "Nama Ketua Yayasan",
    "signer_title": "Ketua Yayasan YPI Tunas Harapan Ilahi",
    "signature_path": None,
    "logo_path": None,
    "app_name": "THI Learning Ecosystem",
    "app_subtitle": "YPI Tunas Harapan Ilahi",
    "institution_name": "YPI Tunas Harapan Ilahi",
    "cert_header_text": "YAYASAN PENDIDIKAN ISLAM TUNAS HARAPAN ILAHI · THI LEARNING ECOSYSTEM",
    "cert_title_online": "SERTIFIKAT KELULUSAN",
    "cert_title_offline": "SERTIFIKAT PELATIHAN",
    "cert_intro_text": "Diberikan kepada",
    "cert_body_online": "atas keberhasilan menyelesaikan seluruh materi, tugas, dan tes kelulusan kursus",
    "cert_body_offline": "sebagai peserta yang telah mengikuti pelatihan tatap muka (offline)",
    "cert_signer_label": "Mengetahui,",
    "cert_footer_note": "Pindai untuk verifikasi keaslian",
    "updated_at": None,
}
SIGNATURE_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


def public_base(request: Request) -> str:
    """The app's public origin: PUBLIC_BASE_URL if set, otherwise derived from proxy headers / request URL."""
    configured = (os.environ.get("PUBLIC_BASE_URL") or "").strip().rstrip("/")
    if configured:
        return configured
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc).split(",")[0].strip()
    return f"{proto}://{host}"


async def get_settings() -> dict:
    doc = await db.settings.find_one({"key": "certificate"}, {"_id": 0, "key": 0}) or {}
    return {**DEFAULT_SETTINGS, **doc}


def settings_out(s: dict) -> dict:
    has_logo = bool(s.get("logo_path"))
    ts = int(s["updated_at"].timestamp()) if s.get("updated_at") else 0
    return {
        "signer_name": s["signer_name"],
        "signer_title": s["signer_title"],
        "app_name": s.get("app_name") or DEFAULT_SETTINGS["app_name"],
        "app_subtitle": s.get("app_subtitle") or DEFAULT_SETTINGS["app_subtitle"],
        "institution_name": s.get("institution_name") or DEFAULT_SETTINGS["institution_name"],
        "cert_header_text": s.get("cert_header_text") or DEFAULT_SETTINGS["cert_header_text"],
        "cert_title_online": s.get("cert_title_online") or DEFAULT_SETTINGS["cert_title_online"],
        "cert_title_offline": s.get("cert_title_offline") or DEFAULT_SETTINGS["cert_title_offline"],
        "cert_intro_text": s.get("cert_intro_text") or DEFAULT_SETTINGS["cert_intro_text"],
        "cert_body_online": s.get("cert_body_online") or DEFAULT_SETTINGS["cert_body_online"],
        "cert_body_offline": s.get("cert_body_offline") or DEFAULT_SETTINGS["cert_body_offline"],
        "cert_signer_label": s.get("cert_signer_label") or DEFAULT_SETTINGS["cert_signer_label"],
        "cert_footer_note": s.get("cert_footer_note") or DEFAULT_SETTINGS["cert_footer_note"],
        "has_signature": bool(s.get("signature_path")),
        "has_logo": has_logo,
        "logo_url": f"/api/branding/logo?v={ts}" if has_logo else None,
        "updated_at": s.get("updated_at"),
    }


@router.get("/branding", response_model=BrandingOut)
async def public_branding():
    s = await get_settings()
    out = settings_out(s)
    return {
        "app_name": out["app_name"],
        "app_subtitle": out["app_subtitle"],
        "institution_name": out["institution_name"],
        "has_logo": out["has_logo"],
        "logo_url": out["logo_url"],
        "updated_at": out["updated_at"],
    }


@router.get("/branding/logo")
async def public_branding_logo():
    s = await get_settings()
    if not s.get("logo_path"):
        raise HTTPException(404, "Belum ada logo lembaga")
    try:
        data, ctype = await run_in_threadpool(get_object, s["logo_path"])
    except FileNotFoundError:
        raise HTTPException(404, "Belum ada logo lembaga")
    return Response(content=data, media_type=ctype, headers={
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/admin/settings/certificate", response_model=CertificateSettings)
async def read_certificate_settings(_: dict = Depends(require_admin)):
    return settings_out(await get_settings())


@router.put("/admin/settings/certificate", response_model=CertificateSettings)
async def update_certificate_settings(body: CertificateSettingsIn, _: dict = Depends(require_admin)):
    payload = {k: (v.strip() if isinstance(v, str) else v) for k, v in body.model_dump(exclude_none=True).items()}
    await db.settings.update_one({"key": "certificate"}, {"$set": {**payload, "updated_at": now_utc()}}, upsert=True)
    return settings_out(await get_settings())


@router.post("/admin/settings/logo", response_model=CertificateSettings)
async def upload_logo(file: UploadFile = File(...), _: dict = Depends(require_admin)):
    ext = SIGNATURE_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(400, "Format logo lembaga harus PNG, JPG, atau WEBP")
    data = await read_upload_limited(
        file,
        3 * 1024 * 1024,
        "Berkas logo lembaga kosong",
        "Ukuran logo lembaga maksimal 3 MB",
        too_large_status=400,
    )
    if not validate_magic_bytes(data, ext):
        raise HTTPException(400, "Isi berkas logo tidak sesuai dengan format PNG, JPG, atau WEBP")
    try:
        res = await run_in_threadpool(put_object, f"{APP_NAME}/settings/logo-{uuid.uuid4()}.{ext}", data, file.content_type)
    except Exception:
        raise HTTPException(503, "Penyimpanan sedang tidak tersedia, coba lagi")
    await db.settings.update_one({"key": "certificate"}, {"$set": {"logo_path": res["path"], "updated_at": now_utc()}}, upsert=True)
    return settings_out(await get_settings())


@router.delete("/admin/settings/logo", response_model=CertificateSettings)
async def delete_logo(_: dict = Depends(require_admin)):
    await db.settings.update_one({"key": "certificate"}, {"$set": {"logo_path": None, "updated_at": now_utc()}}, upsert=True)
    return settings_out(await get_settings())


@router.post("/admin/settings/signature", response_model=CertificateSettings)
async def upload_signature(file: UploadFile = File(...), _: dict = Depends(require_admin)):
    ext = SIGNATURE_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(400, "Format tanda tangan harus PNG, JPG, atau WEBP")
    data = await read_upload_limited(
        file,
        3 * 1024 * 1024,
        "Berkas tanda tangan kosong",
        "Ukuran gambar tanda tangan maksimal 3 MB",
        too_large_status=400,
    )
    if not validate_magic_bytes(data, ext):
        raise HTTPException(400, "Isi berkas tanda tangan tidak sesuai dengan format PNG, JPG, atau WEBP")
    try:
        res = await run_in_threadpool(put_object, f"{APP_NAME}/settings/signature-{uuid.uuid4()}.{ext}", data, file.content_type)
    except Exception:
        raise HTTPException(503, "Penyimpanan sedang tidak tersedia, coba lagi")
    await db.settings.update_one({"key": "certificate"}, {"$set": {"signature_path": res["path"], "updated_at": now_utc()}}, upsert=True)
    return settings_out(await get_settings())


@router.get("/admin/settings/signature")
async def signature_image(_: dict = Depends(require_admin)):
    s = await get_settings()
    if not s.get("signature_path"):
        raise HTTPException(404, "Belum ada tanda tangan")
    data, ctype = await run_in_threadpool(get_object, s["signature_path"])
    return Response(content=data, media_type=ctype, headers={
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/certificates/{serial}/pdf")
async def certificate_pdf(serial: str, request: Request, user: dict = Depends(current_user)):
    cert = await db.certificates.find_one({"serial": serial.strip().upper()}, {"_id": 0})
    if not cert or (user["role"] not in ("viewer", "admin", "superadmin") and cert["user_id"] != user["id"]):
        raise HTTPException(404, "Sertifikat tidak ditemukan")
    s = await get_settings()
    signature = None
    if s.get("signature_path"):
        try:
            signature, _ = await run_in_threadpool(get_object, s["signature_path"])
        except Exception:
            logger.warning("Signature image unavailable; rendering certificate without it")
    logo = None
    if s.get("logo_path"):
        try:
            logo, _ = await run_in_threadpool(get_object, s["logo_path"])
        except Exception:
            logger.warning("Institution logo unavailable; rendering certificate without it")
    pdf = await run_in_threadpool(render_certificate, cert, s, f"{public_base(request)}/verify/{cert['serial']}", signature, logo)
    fname = sanitize_download_filename(f"Sertifikat-{cert['serial']}.pdf", "Sertifikat.pdf")
    return Response(content=pdf, media_type="application/pdf",
                    headers={
                        "Content-Disposition": f'attachment; filename="{fname}"',
                        "X-Content-Type-Options": "nosniff",
                    })


@router.get("/admin/reminders/preview", response_model=ReminderPreview)
async def reminders_preview(_: dict = Depends(require_admin)):
    pending = await pending_reminders()
    last = await db.reminder_runs.find_one({}, {"_id": 0}, sort=[("at", -1)])
    return {"due_date": target_date(), "email_mode": email_mode(),
            "recipients": [{"full_name": p["user"]["full_name"], "email": p["user"]["email"], "unit": p["user"]["unit"],
                            "items": [f"{i['label']} — {i['course_title']}" for i in p["items"]]} for p in pending],
            "last_run": last}


@router.post("/admin/reminders/run", response_model=ReminderRunOut, status_code=202)
async def reminders_run_now(request: Request, background: BackgroundTasks, _: dict = Depends(require_admin)):
    run_id = f"manual-{uuid.uuid4()}"
    background.add_task(run_reminders, run_id, public_base(request))
    return {"accepted": True, "run_id": run_id}


@router.post("/cron/deadline-reminders", status_code=202)
async def cron_deadline_reminders(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    if not secret or not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:], secret):
        raise HTTPException(401, "unauthorized")
    try:
        envelope = await request.json()
    except Exception:
        envelope = {}
    if envelope is not None and not isinstance(envelope, dict):
        raise HTTPException(400, "invalid body")
    run_id = request.headers.get("x-webhook-id") or (envelope or {}).get("run_id") or f"cron-{uuid.uuid4()}"
    try:
        await db.cron_runs.insert_one({"_id": run_id, "at": now_utc()})
    except Exception:  # duplicate delivery of the same run
        return {"accepted": True, "duplicate": True}
    background.add_task(run_reminders, run_id, public_base(request))
    return {"accepted": True}
