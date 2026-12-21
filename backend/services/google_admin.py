"""Backup Google sign-in for admins (Emergent-managed Google OAuth).

Google only proves the email; access is granted only when that email belongs to an active LMS admin
(synced from HRMS). The LMS then issues its own `lms_session` cookie, same as the HRMS flow.
"""
import httpx

from lib.db import db

SESSION_DATA_URL = "https://api.emergent.sh/auth/v1/env/oauth/session-data"


async def google_email(session_id: str) -> str | None:
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(SESSION_DATA_URL, headers={"X-Session-ID": session_id})
    if resp.status_code != 200:
        return None
    return (resp.json().get("email") or "").strip().lower() or None


async def find_admin(email: str) -> dict | None:
    return await db.users.find_one({"email": email, "role": "admin"}, {"_id": 0})
