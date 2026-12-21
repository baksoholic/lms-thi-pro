import os
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from emailer import EMAIL_REPLY_TO, SMTP_KEYS, email_mode
from lib.auth import require_admin
from lib.db import db
from models.schemas import Course, CourseIn, DriveCheck, IntegrationStatus, ReviewIn, Submission, now_utc
from services import hrms_sso
from services.drive import check_drive, drive_configured
from services.progress import ensure_certificate, log_activity, submission_out

router = APIRouter(prefix="/admin", tags=["admin"])

STATUS_LABEL = {"perlu_revisi": "Perlu Revisi", "selesai": "Selesai"}
PLACEHOLDER_PREFIXES = ("change-me", "dev-only")


@router.get("/integrations", response_model=IntegrationStatus)
async def integrations(_: dict = Depends(require_admin)):
    def is_set(name: str) -> bool:
        v = (os.environ.get(name) or "").strip()
        return bool(v) and not v.startswith(PLACEHOLDER_PREFIXES)

    hrms_items = [{"name": n, "is_set": is_set(n)} for n in
                  ("HRMS_SSO_URL", "HRMS_CLIENT_ID", "HRMS_CLIENT_SECRET", "HRMS_JWT_SECRET", "HRMS_CALLBACK_URL")]
    drive_items = [{"name": n, "is_set": is_set(n)} for n in
                   ("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_DRIVE_REFRESH_TOKEN", "GOOGLE_DRIVE_FOLDER_ID")]
    admins = await db.users.find({"role": "admin", "is_active": True}, {"_id": 0, "email": 1}).to_list(100)
    return {"hrms_mock_mode": hrms_sso.mock_mode(),
            "hrms_ready": all(i["is_set"] for i in hrms_items) and hrms_sso.cfg("HRMS_CLIENT_ID") != "lms-thi-client",
            "hrms_items": hrms_items, "hrms_callback_url": hrms_sso.cfg("HRMS_CALLBACK_URL"),
            "drive_configured": drive_configured(), "drive_items": drive_items,
            "google_admin_login": (os.environ.get("GOOGLE_ADMIN_LOGIN_ENABLED") or "false").strip().lower() in ("1", "true", "yes"),
            "admin_emails": [a["email"] for a in admins],
            "email_mode": email_mode(), "smtp_items": [{"name": n, "is_set": is_set(n)} for n in SMTP_KEYS],
            "reply_to": EMAIL_REPLY_TO}


@router.post("/integrations/drive/check", response_model=DriveCheck)
async def drive_check(_: dict = Depends(require_admin)):
    return await check_drive()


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
