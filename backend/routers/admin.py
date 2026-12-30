import logging
import re
import uuid
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from emailer import EMAIL_REPLY_TO, SMTP_DEFAULTS, email_mode, reply_to_email
from lib.auth import hash_password, require_admin, require_course_manager, require_superadmin, serialize_user
from lib.bootstrap import ensure_unit_exists
from lib.db import db
from models.schemas import (Course, CourseIn, DriveCheck, HrmsSyncOut, IntegrationStatus, IntegrationUpdateIn, ReviewIn,
                            Submission, User, UserCreateIn, UserRoleIn, UserStatusIn, UserUpdateIn, new_id, now_utc)
from services import hrms_sso
from services.drive import check_drive, drive_configured, reset_token_cache, upload_to_drive
from services.hrms_sync import sync_certificate_to_hrms
from services.integration_config import (ALL_KEYS, DRIVE_KEYS, SMTP_KEYS, get_setting, last_updated_at,
                                         load_integration_config, public_values, save_integration_config,
                                         setting_meta)
from services.progress import ensure_certificate, log_activity, submission_out
from storage import APP_NAME, put_object, read_upload_limited, validate_magic_bytes

router = APIRouter(prefix="/admin", tags=["admin"])
logger = logging.getLogger(__name__)

STATUS_LABEL = {"perlu_revisi": "Perlu Revisi", "selesai": "Selesai"}
HRMS_STATUS_KEYS = (
    "HRMS_SSO_URL",
    "HRMS_CLIENT_ID",
    "HRMS_CLIENT_SECRET",
    "HRMS_JWT_SECRET",
    "HRMS_CALLBACK_URL",
    "HRMS_EMPLOYEES_SYNC_URL",
    "HRMS_TRAINING_SYNC_URL",
    "HRMS_SYNC_SECRET",
)
URL_KEYS = ("HRMS_SSO_URL", "HRMS_CALLBACK_URL", "HRMS_EMPLOYEES_SYNC_URL", "HRMS_TRAINING_SYNC_URL")
EMAIL_KEYS = ("SMTP_USER", "SMTP_FROM_EMAIL", "EMAIL_REPLY_TO")
THUMBNAIL_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}
MATERIAL_MAX_BYTES = 25 * 1024 * 1024
MATERIAL_MIMES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "zip": "application/zip",
}


async def _build_integration_status() -> dict:
    hrms_items = [setting_meta(n) for n in HRMS_STATUS_KEYS]
    drive_items = [setting_meta(n) for n in DRIVE_KEYS]
    smtp_items = [setting_meta(n) for n in SMTP_KEYS]
    vals = public_values()
    vals.setdefault("SMTP_HOST", "")
    for k, default in SMTP_DEFAULTS.items():
        if not vals.get(k):
            vals[k] = default
    if not vals.get("EMAIL_REPLY_TO"):
        vals["EMAIL_REPLY_TO"] = EMAIL_REPLY_TO
    admins = await db.users.find({"role": "superadmin", "is_active": True}, {"_id": 0, "email": 1}).to_list(100)
    return {
        "hrms_ready": hrms_sso.sso_configured(),
        "hrms_items": hrms_items,
        "hrms_callback_url": hrms_sso.cfg("HRMS_CALLBACK_URL"),
        "drive_configured": drive_configured(),
        "drive_items": drive_items,
        "admin_emails": [a["email"] for a in admins],
        "email_mode": email_mode(),
        "smtp_items": smtp_items,
        "reply_to": reply_to_email(),
        "values": vals,
        "updated_at": last_updated_at(),
    }


@router.get("/integrations", response_model=IntegrationStatus)
async def integrations(_: dict = Depends(require_superadmin)):
    await load_integration_config()
    return await _build_integration_status()


@router.put("/integrations", response_model=IntegrationStatus)
async def update_integrations(body: IntegrationUpdateIn, admin: dict = Depends(require_superadmin)):
    unknown = sorted(set(body.values) - set(ALL_KEYS))
    if unknown:
        raise HTTPException(422, f"Kunci konfigurasi tidak dikenal: {', '.join(unknown)}")
    cleaned: dict[str, Optional[str]] = {}
    for key, raw in body.values.items():
        if raw is None or not str(raw).strip():
            cleaned[key] = None
            continue
        val = str(raw).strip()
        if any(c in val for c in "\r\n"):
            raise HTTPException(422, f"Nilai {key} tidak boleh mengandung baris baru")
        if key in URL_KEYS:
            if not val.startswith(("http://", "https://")):
                raise HTTPException(422, f"{key} harus diawali http:// atau https://")
        elif key == "SMTP_PORT":
            try:
                port = int(val)
            except ValueError:
                raise HTTPException(422, "SMTP_PORT harus berupa angka (mis. 587 atau 465)")
            if not 1 <= port <= 65535:
                raise HTTPException(422, "SMTP_PORT harus di antara 1 sampai 65535")
            val = str(port)
        elif key in EMAIL_KEYS:
            if "@" not in val or " " in val:
                raise HTTPException(422, f"Format email pada {key} tidak valid")
        cleaned[key] = val

    changed = await save_integration_config(cleaned, admin["id"])
    if changed & set(DRIVE_KEYS):
        reset_token_cache()
    if changed:
        names = ", ".join(sorted(changed))
        await log_activity(admin["id"], "module", f"Memperbarui konfigurasi integrasi ({names})")
    return await _build_integration_status()


@router.post("/integrations/drive/check", response_model=DriveCheck)
async def drive_check(_: dict = Depends(require_superadmin)):
    await load_integration_config()
    return await check_drive()


@router.post("/certificates/{serial}/sync-hrms")
async def sync_certificate_hrms(serial: str, _: dict = Depends(require_admin)):
    cert = await db.certificates.find_one({"serial": serial.strip().upper()}, {"_id": 0})
    if not cert:
        raise HTTPException(404, "Sertifikat tidak ditemukan")
    return await sync_certificate_to_hrms(cert)


# ---------- Super Admin: User & Role Management ----------
@router.get("/users", response_model=list[User])
async def list_users(unit: Optional[str] = None, role: Optional[str] = None, q: Optional[str] = None,
                     _: dict = Depends(require_superadmin)):
    flt: dict = {}
    if unit:
        flt["unit"] = unit
    if role:
        flt["role"] = role
    if q:
        pat = re.escape(q.strip())
        flt["$or"] = [
            {"full_name": {"$regex": pat, "$options": "i"}},
            {"employee_id": {"$regex": pat, "$options": "i"}},
            {"email": {"$regex": pat, "$options": "i"}},
        ]
    docs = await db.users.find(flt, {"_id": 0}).sort([("role", -1), ("full_name", 1)]).to_list(2000)
    return [serialize_user(d) for d in docs]


@router.post("/users", response_model=User, status_code=201)
async def create_user(body: UserCreateIn, admin: dict = Depends(require_superadmin)):
    email = body.email.strip().lower()
    emp_id = body.employee_id.strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email sudah terdaftar")
    if await db.users.find_one({"employee_id": emp_id}):
        raise HTTPException(409, "NIP / ID Pegawai sudah terdaftar")
    if body.password and len(body.password) < 8:
        raise HTTPException(422, "Kata sandi minimal 8 karakter")

    now = now_utc()
    doc = {
        "id": new_id(),
        "employee_id": emp_id,
        "full_name": body.full_name.strip(),
        "email": email,
        "unit": body.unit,
        "position": body.position.strip(),
        "role": body.role,
        "is_active": body.is_active,
        "created_at": now,
        "updated_at": now,
        "last_login_at": None,
    }
    if body.password:
        doc["password_hash"] = hash_password(body.password)
    await db.users.insert_one(doc.copy())
    await log_activity(admin["id"], "module", f"Menambahkan pengguna {doc['full_name']} ({doc['role']})")
    return User(**serialize_user(doc))


@router.patch("/users/{user_id}/role", response_model=User)
async def update_user_role(user_id: str, body: UserRoleIn, admin: dict = Depends(require_superadmin)):
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if target["id"] == admin["id"] and body.role != "superadmin":
        raise HTTPException(400, "Tidak dapat menurunkan peran akun Anda sendiri")
    await db.users.update_one({"id": user_id}, {"$set": {"role": body.role, "updated_at": now_utc()}})
    target["role"] = body.role
    await log_activity(admin["id"], "module", f"Mengubah peran {target['full_name']} menjadi {body.role}")
    return User(**serialize_user(target))


@router.patch("/users/{user_id}/status", response_model=User)
async def update_user_status(user_id: str, body: UserStatusIn, admin: dict = Depends(require_superadmin)):
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if target["id"] == admin["id"] and not body.is_active:
        raise HTTPException(400, "Tidak dapat menonaktifkan akun Anda sendiri")
    await db.users.update_one({"id": user_id}, {"$set": {"is_active": body.is_active, "updated_at": now_utc()}})
    target["is_active"] = body.is_active
    await log_activity(admin["id"], "module", f"{'Mengaktifkan' if body.is_active else 'Menonaktifkan'} akun {target['full_name']}")
    return User(**serialize_user(target))


@router.put("/users/{user_id}", response_model=User)
async def update_user_profile(user_id: str, body: UserUpdateIn, admin: dict = Depends(require_superadmin)):
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    email = body.email.strip().lower()
    emp_id = body.employee_id.strip()
    unit = body.unit.strip().upper()
    full_name = body.full_name.strip()
    position = body.position.strip()
    if await db.users.find_one({"email": email, "id": {"$ne": user_id}}):
        raise HTTPException(409, "Email sudah digunakan pengguna lain")
    if await db.users.find_one({"employee_id": emp_id, "id": {"$ne": user_id}}):
        raise HTTPException(409, "NIP / ID Pegawai sudah digunakan pengguna lain")

    upd = {
        "employee_id": emp_id,
        "full_name": full_name,
        "email": email,
        "unit": unit,
        "position": position,
        "updated_at": now_utc(),
    }
    await db.users.update_one({"id": user_id}, {"$set": upd})
    await ensure_unit_exists(unit, source="lms")
    await db.user_presence.update_one(
        {"user_id": user_id},
        {"$set": {"full_name": full_name, "unit": unit, "position": position}},
    )
    await db.certificates.update_many(
        {"user_id": user_id},
        {"$set": {"user_name": full_name, "employee_id": emp_id, "unit": unit}},
    )
    target.update(upd)
    await log_activity(admin["id"], "module", f"Memperbarui profil {full_name} (unit {unit}, jabatan {position})")
    return User(**serialize_user(target))


@router.post("/users/sync-hrms", response_model=HrmsSyncOut)
async def sync_users_from_hrms(admin: dict = Depends(require_superadmin)):
    await load_integration_config()
    explicit = get_setting("HRMS_EMPLOYEES_SYNC_URL")
    base = get_setting("HRMS_SSO_URL").rstrip("/")
    url = explicit or (f"{base}/api/integrations/lms/employees" if base else "")
    secret = get_setting("HRMS_SYNC_SECRET")
    if not url or not secret:
        raise HTTPException(
            400,
            "Integrasi HRMS belum lengkap. Isi URL Server HRMS (atau Endpoint Tarik Pegawai) dan Secret Key Sinkronisasi di menu Integrasi.",
        )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                url,
                headers={"Authorization": f"Bearer {secret}", "X-LMS-Secret": secret},
            )
    except Exception as exc:
        logger.warning("HRMS employee sync request failed: %s", exc)
        raise HTTPException(502, f"Gagal menghubungi server HRMS: {exc}")

    if resp.status_code >= 400:
        raise HTTPException(502, f"Server HRMS menolak permintaan (HTTP {resp.status_code}): {resp.text[:160]}")

    payload = resp.json()
    if isinstance(payload, list):
        rows = payload
    elif isinstance(payload, dict):
        rows = payload.get("employees") or payload.get("users") or payload.get("items") or payload.get("data") or []
    else:
        rows = []

    if not isinstance(rows, list):
        raise HTTPException(502, "Format respons daftar pegawai dari HRMS tidak valid")

    created = 0
    updated = 0
    skipped = 0
    now = now_utc()
    valid_roles = {"guru", "fasilitator", "viewer", "admin", "superadmin"}

    for item in rows:
        if not isinstance(item, dict):
            skipped += 1
            continue
        emp_id = str(item.get("employee_id") or item.get("nip") or "").strip()
        full_name = str(item.get("full_name") or item.get("name") or "").strip()
        email = str(item.get("email") or "").strip().lower()
        unit = str(item.get("unit") or "").strip().upper()
        position = str(item.get("position") or item.get("jabatan") or "Pegawai").strip()
        if not emp_id or not full_name or not email or not unit:
            skipped += 1
            continue

        is_active = bool(item.get("is_active", True))
        incoming_role = str(item.get("role") or "guru").strip().lower()
        role = incoming_role if incoming_role in valid_roles else "guru"
        await ensure_unit_exists(unit, source="hrms")

        existing = await db.users.find_one({"employee_id": emp_id}) or await db.users.find_one({"email": email})
        if existing:
            await db.users.update_one(
                {"id": existing["id"]},
                {"$set": {
                    "employee_id": emp_id,
                    "full_name": full_name,
                    "email": email,
                    "unit": unit,
                    "position": position,
                    "is_active": is_active,
                    "updated_at": now,
                }},
            )
            updated += 1
        else:
            await db.users.insert_one({
                "id": new_id(),
                "employee_id": emp_id,
                "full_name": full_name,
                "email": email,
                "unit": unit,
                "position": position,
                "role": role,
                "is_active": is_active,
                "created_at": now,
                "updated_at": now,
                "last_login_at": None,
            })
            created += 1

    msg = f"Sinkronisasi HRMS selesai: {created} ditambahkan, {updated} diperbarui, {skipped} dilewati."
    await log_activity(admin["id"], "module", msg)
    return {"fetched": len(rows), "created": created, "updated": updated, "skipped": skipped, "message": msg}


@router.post("/courses/thumbnail")
async def upload_course_thumbnail(file: UploadFile = File(...), _: dict = Depends(require_course_manager)):
    ext = THUMBNAIL_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(400, "Format gambar sampul harus PNG, JPG, WEBP, atau GIF")
    data = await read_upload_limited(
        file,
        5 * 1024 * 1024,
        "Gambar sampul kosong",
        "Ukuran gambar sampul maksimal 5 MB",
        too_large_status=400,
    )
    if not validate_magic_bytes(data, ext):
        raise HTTPException(400, "Isi gambar sampul tidak sesuai dengan format PNG, JPG, WEBP, atau GIF")
    filename = f"{uuid.uuid4().hex}.{ext}"
    try:
        await run_in_threadpool(put_object, f"{APP_NAME}/thumbnails/{filename}", data, file.content_type)
    except Exception:
        raise HTTPException(503, "Penyimpanan gambar sedang tidak tersedia, coba lagi")
    return {"url": f"/api/courses/thumbnail/{filename}"}


@router.post("/modules/material")
async def upload_module_material(file: UploadFile = File(...), _: dict = Depends(require_course_manager)):
    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ""
    if ext not in MATERIAL_MIMES:
        raise HTTPException(400, "Format modul harus PDF, DOCX, PPTX, XLSX, ZIP, atau gambar (PNG/JPG/WEBP)")
    data = await read_upload_limited(
        file,
        MATERIAL_MAX_BYTES,
        "Berkas modul kosong",
        "Ukuran berkas modul maksimal 25 MB",
    )
    if not validate_magic_bytes(data, ext):
        raise HTTPException(400, "Isi berkas modul tidak sesuai dengan format yang dipilih")

    content_type = MATERIAL_MIMES[ext]
    material_id = new_id()
    safe_name = (file.filename or f"modul.{ext}").strip()
    meta = None
    storage_path = None
    if drive_configured():
        try:
            res = await upload_to_drive(f"MODUL_{material_id[:8]}_{safe_name}", data, content_type)
            meta = {"storage": "google_drive", "drive_file_id": res["id"], "drive_link": res.get("webViewLink")}
        except Exception as exc:
            logger.error("Drive material upload failed, falling back to local storage: %s", exc)
    if meta is None:
        path = f"{APP_NAME}/materials/{material_id}.{ext}"
        try:
            res = await run_in_threadpool(put_object, path, data, content_type)
        except Exception as exc:
            logger.error("Local material upload failed: %s", exc)
            raise HTTPException(503, "Penyimpanan berkas sedang tidak tersedia, coba lagi sebentar")
        storage_path = res["path"]
        meta = {"storage": "app_storage", "drive_file_id": None, "drive_link": None}

    return {
        "id": material_id,
        "filename": safe_name,
        "content_type": content_type,
        "size": len(data),
        "storage_path": storage_path,
        **meta,
    }


@router.get("/courses/{course_id}", response_model=Course)
async def get_course(course_id: str, user: dict = Depends(require_course_manager)):
    doc = await db.courses.find_one({"id": course_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Kursus tidak ditemukan")
    if user["role"] == "fasilitator" and doc.get("created_by") != user["id"]:
        raise HTTPException(403, "Anda hanya dapat mengelola kursus yang Anda buat sendiri")
    return doc


def _validate(body: CourseIn) -> None:
    for m in body.modules:
        for q in m.quiz:
            if q.type == "mcq" and (len(q.options) < 2 or q.correct_index is None or not 0 <= q.correct_index < len(q.options)):
                raise HTTPException(422, f"Soal pilihan ganda \"{q.prompt[:40]}\" butuh ≥2 opsi dan kunci jawaban")
    for q in body.final_questions:
        if q.type != "mcq" or len(q.options) < 2 or q.correct_index is None or not 0 <= q.correct_index < len(q.options):
            raise HTTPException(422, "Soal tes kelulusan harus pilihan ganda dengan ≥2 opsi dan kunci jawaban")


@router.post("/courses", response_model=Course)
async def create_course(body: CourseIn, user: dict = Depends(require_course_manager)):
    _validate(body)
    course = Course(**body.model_dump(), created_by=user["id"], created_by_name=user["full_name"])
    await db.courses.insert_one(course.model_dump())
    await log_activity(user["id"], "module", f"Membuat kursus \"{course.title}\"")
    return course


@router.put("/courses/{course_id}", response_model=Course)
async def update_course(course_id: str, body: CourseIn, user: dict = Depends(require_course_manager)):
    existing = await db.courses.find_one({"id": course_id}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Kursus tidak ditemukan")
    if user["role"] == "fasilitator" and existing.get("created_by") != user["id"]:
        raise HTTPException(403, "Anda hanya dapat mengubah kursus yang Anda buat sendiri")
    _validate(body)
    course = Course(
        **body.model_dump(),
        id=course_id,
        created_by=existing.get("created_by") or user["id"],
        created_by_name=existing.get("created_by_name") or user["full_name"],
        created_at=existing["created_at"],
    )
    await db.courses.update_one({"id": course_id}, {"$set": course.model_dump()})
    return course


@router.get("/submissions", response_model=list[Submission])
async def list_submissions(status: Optional[str] = None, unit: Optional[str] = None, q: Optional[str] = None,
                           user: dict = Depends(require_course_manager)):
    course_flt: dict = {"created_by": user["id"]} if user["role"] == "fasilitator" else {}
    courses = {c["id"]: c async for c in db.courses.find(course_flt, {"_id": 0})}
    flt: dict = {"status": status} if status else {}
    if user["role"] == "fasilitator":
        flt["course_id"] = {"$in": list(courses)}
    docs = await db.submissions.find(flt, {"_id": 0}).sort("submitted_at", -1).to_list(1000)
    users = {u["id"]: u async for u in db.users.find({"id": {"$in": [d["user_id"] for d in docs]}}, {"_id": 0})}
    out = []
    pattern = re.compile(re.escape(q), re.I) if q else None
    for d in docs:
        u = users.get(d["user_id"], {})
        if unit and u.get("unit") != unit:
            continue
        s = submission_out(d, u, courses.get(d["course_id"], {}))
        if pattern and not (pattern.search(s["user_name"]) or pattern.search(s["course_title"])):
            continue
        out.append(s)
    return out


@router.patch("/submissions/{submission_id}/review", response_model=Submission)
async def review_submission(submission_id: str, body: ReviewIn, admin: dict = Depends(require_course_manager)):
    doc = await db.submissions.find_one({"id": submission_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Tugas tidak ditemukan")
    course = await db.courses.find_one({"id": doc["course_id"]}, {"_id": 0}) or {}
    if admin["role"] == "fasilitator" and course.get("created_by") != admin["id"]:
        raise HTTPException(403, "Anda hanya dapat menilai tugas pada kursus yang Anda buat sendiri")
    if body.status == "selesai" and body.grade is None:
        raise HTTPException(422, "Isi nilai untuk menandai tugas selesai")
    upd = {"status": body.status, "grade": body.grade, "feedback": body.feedback, "reviewed_at": now_utc(),
           "reviewer_id": admin["id"]}
    await db.submissions.update_one({"id": submission_id}, {"$set": upd})
    doc.update(upd)
    user = await db.users.find_one({"id": doc["user_id"]}, {"_id": 0}) or {}
    await log_activity(doc["user_id"], "review",
                       f"Tugas di \"{course.get('title', '-')}\" ditinjau: {STATUS_LABEL[body.status]}"
                       + (f" (nilai {body.grade})" if body.grade is not None else ""))
    if user and course:
        await ensure_certificate(user, course)
    return submission_out(doc, user, course)
