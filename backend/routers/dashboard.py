import re
from typing import Optional

from fastapi import APIRouter, Depends

from lib.auth import current_user, require_analytics
from lib.bootstrap import ensure_default_units
from lib.dates import today_iso
from lib.db import db
from models.schemas import AdminDashboard, GuruDashboard
from services.progress import best_final, course_matches_user, load_states, submission_out, summary

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _avg(values: list) -> Optional[int]:
    vals = [v for v in values if v is not None]
    return round(sum(vals) / len(vals)) if vals else None


@router.get("/guru", response_model=GuruDashboard)
async def guru_dashboard(user: dict = Depends(current_user)):
    raw_courses = await db.courses.find({"is_active": True, "units": user["unit"]}, {"_id": 0}).to_list(500)
    courses = [c for c in raw_courses if course_matches_user(c, user)]
    st = (await load_states([user["id"]]))[user["id"]]
    sums = [summary(c, st) for c in courses]
    today = today_iso()
    deadlines = []
    for c in courses:
        for m in c.get("modules", []):
            a = m.get("assignment")
            sub = st.subs.get((c["id"], m["id"]))
            if a and a.get("due_date") and a["due_date"] >= today and (not sub or sub["status"] == "perlu_revisi"):
                deadlines.append({"course_id": c["id"], "course_title": c["title"], "label": a["title"],
                                  "due_date": a["due_date"], "kind": "assignment"})
        if c.get("deadline") and c["deadline"] >= today and c["id"] not in st.certs:
            deadlines.append({"course_id": c["id"], "course_title": c["title"], "label": "Batas akhir kelulusan kursus",
                              "due_date": c["deadline"], "kind": "course"})
    deadlines.sort(key=lambda d: d["due_date"])
    activities = await db.activities.find({"user_id": user["id"]}, {"_id": 0}).sort("at", -1).to_list(8)
    return {"today": today, "kpis": {
        "active_courses": len(courses),
        "avg_progress": _avg([s["progress"] for s in sums]) or 0,
        "pending_reviews": sum(1 for s in st.subs.values() if s["status"] == "menunggu_review"),
        "avg_test_score": _avg([best_final(c, st) for c in courses]),
        "graduated_courses": len([c for c in courses if c["id"] in st.certs])},
        "courses": sums, "deadlines": deadlines[:6], "activities": activities}


@router.get("/admin", response_model=AdminDashboard)
async def admin_dashboard(unit: Optional[str] = None, position: Optional[str] = None, q: Optional[str] = None,
                          me: dict = Depends(require_analytics)):
    await ensure_default_units()
    active_unit_docs = await db.units.find({"is_active": True}, {"_id": 0, "code": 1}).sort([("order", 1), ("code", 1)]).to_list(200)
    unit_codes = [u["code"] for u in active_unit_docs]

    flt: dict = {"role": "guru"}
    if unit:
        flt["unit"] = unit
    if position:
        flt["position"] = {"$regex": f"^{re.escape(position.strip())}", "$options": "i"}
    if q:
        flt["$or"] = [{"full_name": {"$regex": re.escape(q), "$options": "i"}},
                      {"employee_id": {"$regex": re.escape(q), "$options": "i"}},
                      {"position": {"$regex": re.escape(q), "$options": "i"}}]
    teachers = await db.users.find(flt, {"_id": 0}).sort("full_name", 1).to_list(2000)
    course_flt: dict = {"is_active": True}
    if me["role"] == "fasilitator":
        course_flt["created_by"] = me["id"]
    courses = await db.courses.find(course_flt, {"_id": 0}).to_list(500)
    course_map = {c["id"]: c for c in courses}
    states = await load_states([t["id"] for t in teachers])
    rows = []
    for t in teachers:
        st = states[t["id"]]
        mine = [c for c in courses if course_matches_user(c, t)]
        rows.append({**{k: t[k] for k in ("id", "full_name", "employee_id", "unit", "position")},
                     "last_login_at": t.get("last_login_at"),
                     "avg_progress": _avg([summary(c, st)["progress"] for c in mine]) or 0,
                     "graduated": len([c for c in mine if c["id"] in st.certs]),
                     "avg_score": _avg([best_final(c, st) for c in mine])})
    units = []
    for u in (unit_codes if not unit else [unit]):
        r = [x for x in rows if x["unit"] == u]
        units.append({"unit": u, "teachers": len(r), "avg_progress": _avg([x["avg_progress"] for x in r]) or 0,
                      "avg_score": _avg([x["avg_score"] for x in r]), "graduated": sum(x["graduated"] for x in r)})
    teacher_map = {t["id"]: t for t in teachers}
    pending_docs = [
        s for st in states.values() for s in st.subs.values()
        if s["status"] == "menunggu_review" and s["course_id"] in course_map
    ]
    pending_docs.sort(key=lambda d: d["submitted_at"], reverse=True)
    pending = [submission_out(d, teacher_map[d["user_id"]], course_map.get(d["course_id"], {})) for d in pending_docs]
    acts = await db.activities.find({"user_id": {"$in": list(teacher_map)}}, {"_id": 0}).sort("at", -1).to_list(10)
    for a in acts:
        a["text"] = f"{teacher_map[a['user_id']]['full_name']}: {a['text']}"
    return {"today": today_iso(), "kpis": {
        "active_courses": len([c for c in courses if not unit or unit in c["units"]]),
        "total_teachers": len(rows), "avg_progress": _avg([x["avg_progress"] for x in rows]) or 0,
        "pending_reviews": len(pending), "avg_test_score": _avg([x["avg_score"] for x in rows]),
        "graduated": sum(x["graduated"] for x in rows)},
        "units": units, "teachers": rows, "pending": pending[:6], "activities": acts}
