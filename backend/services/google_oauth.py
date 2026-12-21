"""Standard Google OAuth 2.0 (Authorization Code) for:
1. Verifying / linking a Google account from the user's Account Security page.
2. Signing in with Google (only for active LMS/HRMS users whose email or verified google_email matches).

Uses GOOGLE_OAUTH_CLIENT_ID & GOOGLE_OAUTH_CLIENT_SECRET (configured via /admin/integrations or .env).
"""
import os
import secrets
from datetime import timedelta
from urllib.parse import urlencode

import httpx
from fastapi import Request

from lib.db import db
from models.schemas import now_utc
from services.integration_config import get_setting

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


def google_login_configured() -> bool:
    return bool(get_setting("GOOGLE_OAUTH_CLIENT_ID") and get_setting("GOOGLE_OAUTH_CLIENT_SECRET"))


def google_callback_url(request: Request) -> str:
    base = (os.environ.get("PUBLIC_BASE_URL") or "").strip().rstrip("/")
    if not base:
        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc).split(",")[0].strip()
        base = f"{proto}://{host}"
    return f"{base}/api/auth/google/callback"


async def create_google_state(purpose: str, user_id: str | None = None) -> str:
    state = secrets.token_urlsafe(24)
    await db.oauth_states.insert_one({
        "state": state,
        "purpose": purpose,
        "user_id": user_id,
        "created_at": now_utc(),
        "expires_at": now_utc() + timedelta(minutes=10),
    })
    return state


async def consume_google_state(state: str, cookie_state: str | None) -> dict | None:
    if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
        return None
    doc = await db.oauth_states.find_one_and_delete({"state": state})
    if not doc:
        return None
    exp = doc["expires_at"]
    if exp.tzinfo is None:
        from datetime import timezone
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= now_utc():
        return None
    return doc


def google_authorize_url(state: str, redirect_uri: str, login_hint: str | None = None) -> str:
    params = {
        "client_id": get_setting("GOOGLE_OAUTH_CLIENT_ID"),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
    }
    if login_hint:
        params["login_hint"] = login_hint
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


async def exchange_google_code(code: str, redirect_uri: str) -> dict:
    async with httpx.AsyncClient(timeout=15) as client:
        tok = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": get_setting("GOOGLE_OAUTH_CLIENT_ID"),
                "client_secret": get_setting("GOOGLE_OAUTH_CLIENT_SECRET"),
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
        )
        tok.raise_for_status()
        access_token = tok.json()["access_token"]
        info = await client.get(GOOGLE_USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"})
        info.raise_for_status()
        return info.json()
