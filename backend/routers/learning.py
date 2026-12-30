import logging
import re
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from lib.auth import current_user
from lib.db import db
from models.schemas import (Certificate, CertificateVerify, CourseDetail, CourseSummary, FinalResult, FinalStart,
                            FinalSubmitIn, QuizResult, QuizSubmitIn, Submission, new_id, now_utc)
from services.ai_feedback import grade_essays
from services.drive import download_from_drive, drive_configured, upload_to_drive
from services.progress import (aware, course_matches_user, ensure_certificate, load_state, log_activity,
                               requirements, submission_out, summary)
from storage import APP_NAME, get_object, put_object, read_upload_limited, sanitize_download_filename, validate_magic_bytes

router = APIRouter(tags=["learning"])
logger = logging.getLogger(__name__)

MAX_BYTES = 15 * 1024 * 1024
MIME_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp",
}
GRACE = timedelta(seconds=90)


def public_q(q: dict) -> dict:
    return {"id": q["id"], "type": q["type"], "prompt": q["prompt"], "options": q.get("options", [])}


async def course_for(user: dict, course_id: str) -> dict:
    course = await db.courses.find_one({"id": course_id}, {"_id": 0})
    if not course:
        raise HTTPException(404, "Kursus tidak ditemukan")
    if user["role"] in ("viewer", "admin", "superadmin"):
        return course
    if user["role"] == "fasilitator" and course.get("created_by") == user["id"]:
        return course
    if not course.get("is_active", True) or not course_matches_user(course, user):
        raise HTTPException(403, "Kursus ini bukan untuk unit atau jabatan Anda")
    return course


def module_of(course: dict, module_id: str) -> dict:
    mod = next((m for m in course.get("modules", []) if m["id"] == module_id), None)
    if not mod:
        raise HTTPException(404, "Modul tidak ditemukan")
    return mod


@router.get("/courses", response_model=list[CourseSummary])
async def list_courses(unit: Optional[str] = None, q: Optional[str] = None, mine: bool = False,
                       user: dict = Depends(current_user)):
    flt: dict = {}
    if mine and user["role"] == "fasilitator":
        flt = {"created_by": user["id"]}
    elif user["role"] in ("viewer", "admin", "superadmin"):
        if unit:
            flt["units"] = unit
    elif user["role"] == "fasilitator":
        flt = {"$or": [{"created_by": user["id"]}, {"is_active": True, "units": user["unit"]}]}
        if unit:
            flt["units"] = unit
    else:
        flt = {"is_active": True, "units": user["unit"]}
    if q:
        flt["title"] = {"$regex": re.escape(q), "$options": "i"}
    courses = await db.courses.find(flt, {"_id": 0}).sort("created_at", -1).to_list(500)
    if user["role"] == "guru":
        courses = [c for c in courses if course_matches_user(c, user)]
    elif user["role"] == "fasilitator" and not mine:
        courses = [c for c in courses if c.get("created_by") == user["id"] or course_matches_user(c, user)]
    st = await load_state(user["id"])
    return [summary(c, st) for c in courses]


async def build_detail(user: dict, course: dict) -> dict:
    st = await load_state(user["id"])
    done = st.completed.get(course["id"], set())
    modules = []
    for m in course.get("modules", []):
        sub = st.subs.get((course["id"], m["id"]))
        best, count = st.quiz.get((course["id"], m["id"]), (None, 0))
        modules.append({**{k: m.get(k) for k in ("id", "title", "description", "video_url", "content",
                                                   "duration_minutes", "assignment")},
                        "materials": [{**mat, "storage_path": None} for mat in m.get("materials", [])],
                        "quiz": [public_q(q) for q in m.get("quiz", [])], "completed": m["id"] in done,
                        "submission": submission_out(sub, user, course) if sub else None,
                        "quiz_best": best, "quiz_attempts": count})
    attempts = st.finals.get(course["id"], [])
    active = next((a for a in attempts if a.get("submitted_at") is None
                   and aware(a["expires_at"]) + GRACE > now_utc()), None)
    return {**summary(course, st), "passing_grade": course["passing_grade"],
            "max_attempts": course["max_attempts"], "final_duration_minutes": course["final_duration_minutes"],
            "final_question_count": len(course.get("final_questions", [])), "final_attempts_used": len(attempts),
            "requirements": requirements(course, st), "modules": modules,
            "certificate": st.certs.get(course["id"]),
            "active_attempt": {"id": active["id"], "expires_at": active["expires_at"]} if active else None}


@router.get("/courses/thumbnail/{filename}")
async def course_thumbnail(filename: str):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)", filename):
        raise HTTPException(404, "Gambar tidak ditemukan")
    try:
        data, ctype = await run_in_threadpool(get_object, f"{APP_NAME}/thumbnails/{filename}")
    except FileNotFoundError:
        raise HTTPException(404, "Gambar tidak ditemukan")
    return Response(content=data, media_type=ctype, headers={
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/courses/{course_id}/modules/{module_id}/materials/{material_id}")
async def download_module_material(course_id: str, module_id: str, material_id: str, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    mod = module_of(course, module_id)
    mat = next((x for x in mod.get("materials", []) if x.get("id") == material_id), None)
    if not mat:
        raise HTTPException(404, "Berkas modul tidak ditemukan")

    if mat.get("storage") == "google_drive" and mat.get("drive_file_id"):
        try:
            data, ctype = await download_from_drive(mat["drive_file_id"])
        except Exception as exc:
            logger.error("Drive material download failed: %s", exc)
            raise HTTPException(503, "Berkas modul dari Google Drive belum dapat diunduh, coba lagi")
    elif mat.get("storage_path"):
        try:
            data, ctype = await run_in_threadpool(get_object, mat["storage_path"])
        except Exception:
            raise HTTPException(503, "Berkas modul belum dapat diunduh, coba lagi")
    else:
        raise HTTPException(404, "Berkas modul tidak tersedia")

    name = sanitize_download_filename(mat.get("filename"), "modul")
    return Response(
        content=data,
        media_type=mat.get("content_type") or ctype,
        headers={
            "Content-Disposition": f'attachment; filename="{name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/courses/{course_id}", response_model=CourseDetail)
async def course_detail(course_id: str, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    await ensure_certificate(user, course)
    return await build_detail(user, course)


@router.post("/courses/{course_id}/modules/{module_id}/complete", response_model=CourseDetail)
async def complete_module(course_id: str, module_id: str, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    mod = module_of(course, module_id)
    res = await db.module_progress.update_one(
        {"user_id": user["id"], "course_id": course_id, "module_id": module_id},
        {"$setOnInsert": {"completed_at": now_utc()}}, upsert=True)
    if res.upserted_id:
        await log_activity(user["id"], "module", f"Menyelesaikan materi \"{mod['title']}\"")
    await ensure_certificate(user, course)
    return await build_detail(user, course)


@router.post("/courses/{course_id}/modules/{module_id}/submission", response_model=Submission)
async def submit_assignment(course_id: str, module_id: str, file: UploadFile = File(...), note: str = Form(""),
                            user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    mod = module_of(course, module_id)
    if not mod.get("assignment"):
        raise HTTPException(400, "Modul ini tidak memiliki tugas")
    existing = await db.submissions.find_one({"user_id": user["id"], "course_id": course_id, "module_id": module_id})
    if existing and existing["status"] == "selesai":
        raise HTTPException(400, "Tugas sudah dinilai selesai")
    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ""
    if ext not in MIME_TYPES:
        raise HTTPException(400, "Format berkas harus PDF, DOCX, PPTX, atau gambar (PNG/JPG/WEBP)")
    data = await read_upload_limited(file, MAX_BYTES, "Berkas kosong", "Ukuran berkas maksimal 15 MB")
    if not validate_magic_bytes(data, ext):
        raise HTTPException(400, "Isi berkas tidak sesuai dengan format yang dipilih")
    content_type = MIME_TYPES[ext]
    drive_name = f"{user['employee_id']}_{user['full_name']}_{mod['title']}.{ext}"
    meta = None
    if drive_configured():
        try:
            res = await upload_to_drive(drive_name, data, content_type)
            meta = {"storage": "google_drive", "drive_file_id": res["id"], "drive_link": res.get("webViewLink")}
        except Exception as exc:
            logger.error("Drive upload failed, falling back to app storage: %s", exc)
    storage_path = None
    if meta is None:
        path = f"{APP_NAME}/submissions/{user['id']}/{uuid.uuid4()}.{ext}"
        try:
            res = await run_in_threadpool(put_object, path, data, content_type)
        except Exception as exc:
            logger.error("Storage upload failed: %s", exc)
            raise HTTPException(503, "Penyimpanan berkas sedang tidak tersedia, coba lagi sebentar")
        storage_path = res["path"]
        meta = {"storage": "app_storage", "drive_file_id": None, "drive_link": None}
    doc = {"user_id": user["id"], "course_id": course_id, "module_id": module_id, "storage_path": storage_path,
           "file": {"filename": file.filename, "content_type": content_type, "size": len(data), **meta},
           "note": note, "status": "menunggu_review", "grade": None,
           "feedback": existing.get("feedback", "") if existing else "", "submitted_at": now_utc(),
           "reviewed_at": None}
    if existing:
        await db.submissions.update_one({"id": existing["id"]}, {"$set": doc})
        doc["id"] = existing["id"]
    else:
        doc["id"] = new_id()
        await db.submissions.insert_one(doc.copy())
    await log_activity(user["id"], "submission", f"Mengumpulkan tugas \"{mod['assignment']['title']}\"")
    return submission_out(doc, user, course)


@router.get("/submissions/me", response_model=list[Submission])
async def my_submissions(user: dict = Depends(current_user)):
    docs = await db.submissions.find({"user_id": user["id"]}, {"_id": 0}).sort("submitted_at", -1).to_list(500)
    courses = {c["id"]: c async for c in db.courses.find({"id": {"$in": [d["course_id"] for d in docs]}}, {"_id": 0})}
    return [submission_out(d, user, courses.get(d["course_id"], {})) for d in docs]


@router.get("/submissions/{submission_id}/file")
async def submission_file(submission_id: str, user: dict = Depends(current_user)):
    doc = await db.submissions.find_one({"id": submission_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Berkas tidak ditemukan")
    if user["role"] not in ("admin", "superadmin") and doc["user_id"] != user["id"]:
        if user["role"] == "fasilitator":
            course = await db.courses.find_one({"id": doc["course_id"]}, {"_id": 0, "created_by": 1}) or {}
            if course.get("created_by") != user["id"]:
                raise HTTPException(404, "Berkas tidak ditemukan")
        else:
            raise HTTPException(404, "Berkas tidak ditemukan")
    file_meta = doc.get("file") or {}
    if file_meta.get("storage") == "google_drive" and file_meta.get("drive_file_id"):
        try:
            data, ctype = await download_from_drive(file_meta["drive_file_id"])
        except Exception as exc:
            logger.error("Drive submission download failed: %s", exc)
            raise HTTPException(503, "Berkas dari Google Drive belum dapat diunduh, coba lagi")
    elif doc.get("storage_path"):
        try:
            data, ctype = await run_in_threadpool(get_object, doc["storage_path"])
        except Exception:
            raise HTTPException(503, "Berkas belum dapat diunduh, coba lagi")
    else:
        raise HTTPException(404, "Berkas tugas tidak tersedia")
    name = sanitize_download_filename(file_meta.get("filename"), "tugas")
    return Response(content=data, media_type=file_meta.get("content_type") or ctype,
                    headers={
                        "Content-Disposition": f'attachment; filename="{name}"',
                        "X-Content-Type-Options": "nosniff",
                    })


@router.post("/courses/{course_id}/modules/{module_id}/quiz", response_model=QuizResult)
async def submit_quiz(course_id: str, module_id: str, body: QuizSubmitIn, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    mod = module_of(course, module_id)
    questions = mod.get("quiz", [])
    if not questions:
        raise HTTPException(400, "Modul ini tidak memiliki kuis")
    essays = [q for q in questions if q["type"] == "essay"]
    ai = await grade_essays([{"prompt": q["prompt"], "model_answer": q.get("model_answer", ""),
                              "answer": body.answers.get(q["id"], "")} for q in essays])
    ai_map = {q["id"]: (ai[i] if ai else None) for i, q in enumerate(essays)}
    results, points, counted = [], 0.0, 0
    for q in questions:
        ans = body.answers.get(q["id"], "")
        if q["type"] == "mcq":
            ok = ans.isdigit() and int(ans) == q.get("correct_index")
            points += 100 if ok else 0
            counted += 1
            fb = ("Benar! " if ok else "Belum tepat. ") + (q.get("explanation") or "")
            results.append({"question_id": q["id"], "type": "mcq", "correct": ok, "score": 100 if ok else 0,
                            "feedback": fb.strip(), "correct_index": q.get("correct_index")})
        else:
            g = ai_map.get(q["id"])
            if g:
                points += g["score"]
                counted += 1
            results.append({"question_id": q["id"], "type": "essay", "correct": None,
                            "score": g["score"] if g else None,
                            "feedback": g["feedback"] if g else "Umpan balik AI sementara tidak tersedia. Bandingkan jawaban Anda dengan contoh jawaban ideal.",
                            "model_answer": q.get("model_answer", "")})
    score = round(points / counted) if counted else 0
    await db.quiz_attempts.insert_one({"id": new_id(), "user_id": user["id"], "course_id": course_id,
                                       "module_id": module_id, "score": score, "created_at": now_utc()})
    attempts = await db.quiz_attempts.count_documents({"user_id": user["id"], "course_id": course_id, "module_id": module_id})
    await log_activity(user["id"], "quiz", f"Mengerjakan kuis \"{mod['title']}\" — skor {score}")
    return {"score": score, "attempts": attempts, "results": results}


@router.post("/courses/{course_id}/final/start", response_model=FinalStart)
async def start_final(course_id: str, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    questions = course.get("final_questions", [])
    if not questions:
        raise HTTPException(400, "Tes kelulusan belum tersedia")
    st = await load_state(user["id"])
    attempts = st.finals.get(course_id, [])
    if requirements(course, st)["final_passed"]:
        raise HTTPException(400, "Anda sudah lulus tes kelulusan ini")
    active = next((a for a in attempts if a.get("submitted_at") is None
                   and aware(a["expires_at"]) > now_utc()), None)
    if not active:
        if not requirements(course, st)["materials_done"]:
            raise HTTPException(400, "Selesaikan seluruh materi modul sebelum tes kelulusan")
        if len(attempts) >= course["max_attempts"]:
            raise HTTPException(400, "Batas percobaan tes kelulusan sudah habis")
        started = now_utc()
        active = {"id": new_id(), "user_id": user["id"], "course_id": course_id, "started_at": started,
                  "expires_at": started + timedelta(minutes=course["final_duration_minutes"]),
                  "submitted_at": None, "score": 0, "passed": False}
        await db.final_attempts.insert_one(active.copy())
        attempts = attempts + [active]
    return {"attempt_id": active["id"], "started_at": active["started_at"], "expires_at": active["expires_at"],
            "duration_minutes": course["final_duration_minutes"], "passing_grade": course["passing_grade"],
            "attempts_used": len(attempts), "max_attempts": course["max_attempts"],
            "questions": [public_q(q) for q in questions]}


@router.post("/courses/{course_id}/final/{attempt_id}/submit", response_model=FinalResult)
async def submit_final(course_id: str, attempt_id: str, body: FinalSubmitIn, user: dict = Depends(current_user)):
    course = await course_for(user, course_id)
    attempt = await db.final_attempts.find_one({"id": attempt_id, "user_id": user["id"], "course_id": course_id})
    if not attempt:
        raise HTTPException(404, "Percobaan tidak ditemukan")
    if attempt.get("submitted_at") is not None:
        raise HTTPException(400, "Percobaan ini sudah dikumpulkan")
    late = now_utc() > aware(attempt["expires_at"]) + GRACE
    questions = [q for q in course.get("final_questions", []) if q["type"] == "mcq"]
    correct = 0 if late else sum(
        1 for q in questions
        if body.answers.get(q["id"], "").isdigit() and int(body.answers[q["id"]]) == q.get("correct_index"))
    score = round(correct * 100 / len(questions)) if questions else 0
    passed = score >= course["passing_grade"]
    await db.final_attempts.update_one({"id": attempt_id}, {"$set": {
        "submitted_at": now_utc(), "score": score, "passed": passed, "late": late}})
    await log_activity(user["id"], "final", f"Tes kelulusan \"{course['title']}\" — skor {score} ({'lulus' if passed else 'belum lulus'})")
    cert = await ensure_certificate(user, course)
    st = await load_state(user["id"])
    return {"score": score, "passed": passed, "correct_count": correct, "total": len(questions),
            "attempts_used": len(st.finals.get(course_id, [])), "max_attempts": course["max_attempts"],
            "graduation_status": summary(course, st)["graduation_status"], "certificate": cert}


@router.get("/certificates/me", response_model=list[Certificate])
async def my_certificates(user: dict = Depends(current_user)):
    return await db.certificates.find({"user_id": user["id"]}, {"_id": 0}).sort("issued_at", -1).to_list(200)


@router.get("/certificates/verify/{serial}", response_model=CertificateVerify)
async def verify_certificate(serial: str):
    """Public (no login): opened from the QR code printed on each certificate."""
    cert = await db.certificates.find_one({"serial": serial.strip().upper()}, {"_id": 0})
    if not cert:
        raise HTTPException(404, "Sertifikat tidak ditemukan")
    return {
        "valid": True,
        "serial": cert["serial"],
        "user_name": cert["user_name"],
        "unit": cert["unit"],
        "course_title": cert["course_title"],
        "score": cert.get("score"),
        "issued_at": cert["issued_at"],
        "source": cert.get("source", "online"),
        "training_date": cert.get("training_date"),
        "instructor": cert.get("instructor"),
        "duration_hours": cert.get("duration_hours"),
    }
