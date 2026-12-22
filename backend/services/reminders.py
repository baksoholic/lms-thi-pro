"""Daily deadline reminders: one digest email per teacher for items due exactly in 3 days."""
import asyncio
import logging
from datetime import date, timedelta
from html import escape

from emailer import EMAIL_FROM_NAME, EmailError, EmailPaused, email_mode, send_email
from lib.dates import today_iso
from lib.db import db
from models.schemas import new_id, now_utc
from services.progress import course_matches_user, load_states

logger = logging.getLogger(__name__)
DAYS_AHEAD = 3


def target_date() -> str:
    return (date.fromisoformat(today_iso()) + timedelta(days=DAYS_AHEAD)).isoformat()


async def pending_reminders() -> list[dict]:
    """[{user, items:[{course_id, course_title, label, kind}]}] for active teachers with something due in 3 days."""
    # keep email_mode import clean
    _ = email_mode()
    due = target_date()
    teachers = await db.users.find({"role": "guru", "is_active": True}, {"_id": 0}).to_list(5000)
    courses = await db.courses.find({"is_active": True}, {"_id": 0}).to_list(500)
    states = await load_states([t["id"] for t in teachers])
    out = []
    for t in teachers:
        st = states[t["id"]]
        items = []
        for c in (c for c in courses if course_matches_user(c, t)):
            if c["id"] in st.certs:
                continue
            for m in c.get("modules", []):
                a = m.get("assignment")
                sub = st.subs.get((c["id"], m["id"]))
                if a and a.get("due_date") == due and (not sub or sub["status"] == "perlu_revisi"):
                    items.append({"course_id": c["id"], "course_title": c["title"], "label": a["title"], "kind": "assignment"})
            if c.get("deadline") == due:
                items.append({"course_id": c["id"], "course_title": c["title"], "label": "Batas akhir kelulusan kursus", "kind": "course"})
        if items:
            out.append({"user": t, "items": items})
    return out


def render(user: dict, items: list[dict], due: str, base_url: str) -> tuple[str, str]:
    due_label = date.fromisoformat(due).strftime("%d-%m-%Y")
    rows = "".join(
        f'<tr><td style="padding:10px 0;border-bottom:1px solid #e5efe8">'
        f'<div style="font-size:14px;font-weight:bold;color:#0d1f14">{escape(i["label"])}</div>'
        f'<div style="font-size:12px;color:#3b5c49">{escape(i["course_title"])}</div>'
        f'<a href="{escape(base_url)}/courses/{escape(i["course_id"])}" style="font-size:12px;color:#005929">Buka kursus</a>'
        f'</td></tr>' for i in items)
    html = (
        '<table role="presentation" width="100%" style="background:#f3f8f4;padding:24px 0"><tr><td align="center">'
        '<table role="presentation" width="560" style="background:#ffffff;border-radius:16px;padding:28px;font-family:Arial,sans-serif">'
        '<tr><td><div style="font-size:11px;letter-spacing:2px;color:#d97706;font-weight:bold">PENGINGAT TENGGAT</div>'
        f'<h1 style="margin:8px 0 4px;font-size:20px;color:#005929">Assalamu\'alaikum, {escape(user["full_name"])}</h1>'
        f'<p style="font-size:14px;color:#3b5c49;margin:0 0 12px">Berikut hal yang perlu diselesaikan dalam {DAYS_AHEAD} hari '
        f'(tenggat <strong>{due_label}</strong>):</p></td></tr>'
        f'<tr><td><table role="presentation" width="100%">{rows}</table></td></tr>'
        f'<tr><td style="padding-top:20px"><a href="{escape(base_url)}/dashboard" '
        'style="background:#005929;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:bold">'
        'Buka Dashboard LMS</a></td></tr>'
        f'<tr><td style="padding-top:24px;font-size:11px;color:#7a8f82">Dikirim otomatis oleh {escape(EMAIL_FROM_NAME)} — '
        'The THI Learning Excellence System, YPI Tunas Harapan Ilahi. Kami tidak pernah meminta kata sandi melalui email.</td></tr>'
        '</table></td></tr></table>')
    return f"Pengingat: {len(items)} tenggat LMS THI pada {due_label}", html


async def run_reminders(run_id: str, base_url: str) -> dict:
    """Idempotent per teacher per due date (db.reminder_log). Managed email is paced to its rate limit."""
    # keep email_mode import clean
    _ = email_mode()
    due = target_date()
    sent = skipped = failed = 0
    note = None
    pace = False
    for r in await pending_reminders():
        user = r["user"]
        if await db.reminder_log.find_one({"user_id": user["id"], "due_date": due, "status": "sent"}):
            skipped += 1
            continue
        subject, html = render(user, r["items"], due, base_url)
        try:
            via = await send_email(to=user["email"], subject=subject, html=html, idempotency_key=f"reminder-{user['id']}-{due}")
            status, error = "sent", None
            sent += 1
        except (EmailError, ValueError) as exc:
            via, status, error = None, "failed", str(exc)
            failed += 1
            paused = isinstance(exc, EmailPaused)
            note = note or str(exc)
        else:
            paused = False
        await db.reminder_log.insert_one({"id": new_id(), "run_id": run_id, "user_id": user["id"], "email": user["email"],
                                          "due_date": due, "items": len(r["items"]), "status": status, "via": via,
                                          "error": error, "at": now_utc()})
        if paused:
            logger.warning("Reminder run %s stopped early: %s", run_id, error)
            break
        if pace:
            await asyncio.sleep(61)
    summary = {"run_id": run_id, "due_date": due, "sent": sent, "skipped": skipped, "failed": failed, "note": note, "at": now_utc()}
    await db.reminder_runs.insert_one(summary.copy())
    logger.info("Reminder run %s: %s", run_id, {k: summary[k] for k in ("sent", "skipped", "failed")})
    return summary
