import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from emailer import EMAIL_REPLY_TO, SMTP_DEFAULTS, email_mode, reply_to_email
from lib.auth import require_admin, require_superadmin
from lib.db import db
from models.schemas import (Course, CourseIn, DriveCheck, IntegrationStatus, IntegrationUpdateIn, ReviewIn,
                            Submission, User, UserRoleIn, UserStatusIn, now_utc)
from services import hrms_sso
from services.drive import check_drive, drive_configured, reset_token_cache
from services.integration_config import (ALL_KEYS, DRIVE_KEYS, SMTP_KEYS, last_updated_at,
                                         load_integration_config, public_values, save_integration_config,
                                         setting_meta)
from services.progress import ensure_certificate, log_activity, submission_out

router = APIRouter(prefix="/admin", tags=["admin"])

STATUS_LABEL = {"perlu_revisi": "Perlu Revisi", "selesai": "Selesai"}
HRMS_STATUS_KEYS = ("HRMS_SSO_URL", "HRMS_CLIENT_ID", "HRMS_CLIENT_SECRET", "HRMS_JWT_SECRET", "HRMS_CALLBACK_URL")
URL_KEYS = ("HRMS_SSO_URL", "HRMS_CALLBACK_URL")
EMAIL_KEYS = ("SMTP_USER", "SMTP_FROM_EMAIL", "EMAIL_REPLY_TO")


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
    return await db.users.find(flt, {"_id": 0, "password_hash": 0}).sort([("role", -1), ("full_name", 1)]).to_list(2000)


@router.patch("/users/{user_id}/role", response_model=User)
async def update_user_role(user_id: str, body: UserRoleIn, admin: dict = Depends(require_superadmin)):
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if target["id"] == admin["id"] and body.role != "superadmin":
        raise HTTPException(400, "Tidak dapat menurunkan peran akun Anda sendiri")
    await db.users.update_one({"id": user_id}, {"$set": {"role": body.role, "updated_at": now_utc()}})
    target["role"] = body.role
    await log_activity(admin["id"], "module", f"Mengubah peran {target['full_name']} menjadi {body.role}")
    return User(**target)


@router.patch("/users/{user_id}/status", response_model=User)
async def update_user_status(user_id: str, body: UserStatusIn, admin: dict = Depends(require_superadmin)):
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if target["id"] == admin["id"] and not body.is_active:
        raise HTTPException(400, "Tidak dapat menonaktifkan akun Anda sendiri")
    await db.users.update_one({"id": user_id}, {"$set": {"is_active": body.is_active, "updated_at": now_utc()}})
    target["is_active"] = body.is_active
    await log_activity(admin["id"], "module", f"{'Mengaktifkan' if body.is_active else 'Menonaktifkan'} akun {target['full_name']}")
    return User(**target)


@router.get("/courses/{course_id}", response_model=Course)
async def get_course(course_id: str, _: dict = Depends(require_admin)):
    doc = await db.courses.find_one({"id": course_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Kursus tidak ditemukan")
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
async def create_course(body: CourseIn, admin: dict = Depends(require_admin)):
    _validate(body)
    course = Course(**body.model_dump())
    await db.courses.insert_one(course.model_dump())
    await log_activity(admin["id"], "module", f"Membuat kursus \"{course.title}\"")
    return course


@router.put("/courses/{course_id}", response_model=Course)
async def update_course(course_id: str, body: CourseIn, _: dict = Depends(require_admin)):
    existing = await db.courses.find_one({"id": course_id}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Kursus tidak ditemukan")
    _validate(body)
    course = Course(**body.model_dump(), id=course_id, created_at=existing["created_at"])
    await db.courses.update_one({"id": course_id}, {"$set": course.model_dump()})
    return course


@router.get("/submissions", response_model=list[Submission])
async def list_submissions(status: Optional[str] = None, unit: Optional[str] = None, q: Optional[str] = None,
                           _: dict = Depends(require_admin)):
    flt: dict = {"status": status} if status else {}
    docs = await db.submissions.find(flt, {"_id": 0}).sort("submitted_at", -1).to_list(1000)
    users = {u["id"]: u async for u in db.users.find({"id": {"$in": [d["user_id"] for d in docs]}}, {"_id": 0})}
    courses = {c["id"]: c async for c in db.courses.find({}, {"_id": 0})}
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
async def review_submission(submission_id: str, body: ReviewIn, admin: dict = Depends(require_admin)):
    doc = await db.submissions.find_one({"id": submission_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Tugas tidak ditemukan")
    if body.status == "selesai" and body.grade is None:
        raise HTTPException(422, "Isi nilai untuk menandai tugas selesai")
    upd = {"status": body.status, "grade": body.grade, "feedback": body.feedback, "reviewed_at": now_utc(),
           "reviewer_id": admin["id"]}
    await db.submissions.update_one({"id": submission_id}, {"$set": upd})
    doc.update(upd)
    user = await db.users.find_one({"id": doc["user_id"]}, {"_id": 0}) or {}
    course = await db.courses.find_one({"id": doc["course_id"]}, {"_id": 0}) or {}
    await log_activity(doc["user_id"], "review",
                       f"Tugas di \"{course.get('title', '-')}\" ditinjau: {STATUS_LABEL[body.status]}"
                       + (f" (nilai {body.grade})" if body.grade is not None else ""))
    if user and course:
        await ensure_certificate(user, course)
    return submission_out(doc, user, course)
