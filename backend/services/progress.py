"""Per-user learning state + graduation rules (single source for dashboards, course pages and certificates)."""
import secrets
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import timezone
from typing import Optional

from pymongo.errors import DuplicateKeyError

from lib.db import db
from models.schemas import new_id, now_utc
from services.hrms_sync import sync_certificate_to_hrms


@dataclass
class State:
    completed: dict = field(default_factory=lambda: defaultdict(set))      # course_id -> {module_id}
    subs: dict = field(default_factory=dict)                                # (course_id, module_id) -> doc
    quiz: dict = field(default_factory=dict)                                # (course_id, module_id) -> (best, count)
    finals: dict = field(default_factory=lambda: defaultdict(list))         # course_id -> [attempt docs]
    certs: dict = field(default_factory=dict)                               # course_id -> doc


def aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def load_states(user_ids: Optional[list[str]] = None) -> dict[str, State]:
    q = {"user_id": {"$in": user_ids}} if user_ids is not None else {}
    states: dict[str, State] = defaultdict(State)
    async for d in db.module_progress.find(q, {"_id": 0}):
        states[d["user_id"]].completed[d["course_id"]].add(d["module_id"])
    async for d in db.submissions.find(q, {"_id": 0}):
        states[d["user_id"]].subs[(d["course_id"], d["module_id"])] = d
    async for d in db.quiz_attempts.find(q, {"_id": 0}):
        st = states[d["user_id"]]
        best, count = st.quiz.get((d["course_id"], d["module_id"]), (None, 0))
        st.quiz[(d["course_id"], d["module_id"])] = (max(best or 0, d["score"]), count + 1)
    async for d in db.final_attempts.find(q, {"_id": 0}).sort("started_at", 1):
        states[d["user_id"]].finals[d["course_id"]].append(d)
    async for d in db.certificates.find(q, {"_id": 0}):
        states[d["user_id"]].certs[d["course_id"]] = d
    return states


async def load_state(user_id: str) -> State:
    return (await load_states([user_id]))[user_id]


def best_final(course: dict, st: State) -> Optional[int]:
    scores = [a["score"] for a in st.finals.get(course["id"], []) if a.get("submitted_at") is not None]
    return max(scores) if scores else None


def requirements(course: dict, st: State) -> dict:
    mods = course.get("modules", [])
    done = st.completed.get(course["id"], set())
    materials = all(m["id"] in done for m in mods)
    assignments = all(
        (st.subs.get((course["id"], m["id"])) or {}).get("status") == "selesai"
        for m in mods if m.get("assignment"))
    best = best_final(course, st)
    final_ok = best is not None and best >= course["passing_grade"]
    return {"materials_done": materials, "assignments_done": assignments, "final_passed": final_ok}


def course_matches_user(course: dict, user: dict) -> bool:
    """Check whether a course targets the user's unit and (if restricted) position."""
    if user.get("unit") not in course.get("units", []):
        return False
    targets = [t.strip().lower() for t in course.get("target_positions", []) if str(t).strip()]
    if not targets:
        return True
    pos = str(user.get("position") or "").strip().lower()
    if not pos:
        return False
    return any(pos == t or pos.startswith(t + " ") for t in targets)


def summary(course: dict, st: State) -> dict:
    mods = course.get("modules", [])
    done = len([m for m in mods if m["id"] in st.completed.get(course["id"], set())])
    progress = round(done * 100 / len(mods)) if mods else 0
    if course["id"] in st.certs:
        status = "lulus"
    elif done or st.finals.get(course["id"]) or any(k[0] == course["id"] for k in st.subs):
        status = "berjalan"
    else:
        status = "belum_mulai"
    return {"id": course["id"], "title": course["title"], "description": course.get("description", ""),
            "category": course.get("category", ""), "units": course["units"],
            "target_positions": course.get("target_positions", []),
            "thumbnail": course.get("thumbnail", ""), "deadline": course.get("deadline"),
            "is_active": course.get("is_active", True), "module_count": len(mods),
            "completed_modules": done, "progress": progress, "graduation_status": status,
            "best_final_score": best_final(course, st),
            "created_by": course.get("created_by"), "created_by_name": course.get("created_by_name")}


async def log_activity(user_id: str, kind: str, text: str) -> None:
    await db.activities.insert_one({"id": new_id(), "user_id": user_id, "kind": kind, "text": text, "at": now_utc()})


async def ensure_certificate(user: dict, course: dict) -> Optional[dict]:
    """Issue the certificate once every requirement (materials, assignments, passing grade) is met."""
    st = await load_state(user["id"])
    if course["id"] in st.certs:
        return st.certs[course["id"]]
    req = requirements(course, st)
    if not all(req.values()):
        return None
    cert = {"id": new_id(), "serial": f"THI-{now_utc():%Y}-{secrets.token_hex(3).upper()}",
            "user_id": user["id"], "user_name": user["full_name"], "employee_id": user["employee_id"],
            "unit": user["unit"], "course_id": course["id"], "course_title": course["title"],
            "score": best_final(course, st) or 0, "issued_at": now_utc()}
    try:
        await db.certificates.insert_one(cert.copy())
    except DuplicateKeyError:
        return await db.certificates.find_one({"user_id": user["id"], "course_id": course["id"]}, {"_id": 0})
    await log_activity(user["id"], "certificate", f"Lulus kursus \"{course['title']}\" — sertifikat {cert['serial']} terbit")
    await sync_certificate_to_hrms(cert)
    return await db.certificates.find_one({"serial": cert["serial"]}, {"_id": 0}) or cert


def submission_out(doc: dict, user: dict, course: dict) -> dict:
    mod = next((m for m in course.get("modules", []) if m["id"] == doc["module_id"]), {})
    return {**{k: doc.get(k) for k in ("id", "user_id", "course_id", "module_id", "file", "note", "status",
                                         "grade", "feedback", "submitted_at", "reviewed_at")},
            "feedback": doc.get("feedback") or "", "note": doc.get("note") or "",
            "user_name": user.get("full_name", "-"), "user_unit": user.get("unit", "-"),
            "course_title": course.get("title", "-"), "module_title": mod.get("title", "-"),
            "assignment_title": (mod.get("assignment") or {}).get("title", "Tugas")}
