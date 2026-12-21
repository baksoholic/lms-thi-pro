"""HRMS THI SSO (hrms.thi.web.id): OAuth2 authorization-code flow returning a signed id_token (JWT).

Production: set HRMS_MOCK_MODE=false and fill HRMS_* in backend/.env. The token endpoint is expected at
{HRMS_SSO_URL}/oauth/token and to return {"id_token": "<JWT HS256 signed with HRMS_JWT_SECRET>"}.
Mock mode: /mock-hrms in the frontend plays the HRMS consent screen; codes live in db.mock_codes.
"""
import os
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
import jwt

from lib.db import db
from models.schemas import UNITS, now_utc
from services.integration_config import get_setting

ISSUER = "hrms.thi.web.id"


def cfg(name: str, default: str = "") -> str:
    return get_setting(name, default)


def mock_mode() -> bool:
    return cfg("HRMS_MOCK_MODE", "true").lower() == "true"


async def create_state() -> str:
    state = secrets.token_urlsafe(24)
    await db.oauth_states.insert_one({"state": state, "created_at": now_utc(),
                                      "expires_at": now_utc() + timedelta(minutes=10)})
    return state


async def state_exists(state: str) -> bool:
    doc = await db.oauth_states.find_one({"state": state})
    return bool(doc) and _aware(doc["expires_at"]) > now_utc()


async def consume_state(state: str, cookie_state: str | None) -> bool:
    """Anti-CSRF: query state must equal the HttpOnly cookie AND exist (one-time) in the DB."""
    if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
        return False
    doc = await db.oauth_states.find_one_and_delete({"state": state})
    return bool(doc) and _aware(doc["expires_at"]) > now_utc()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def authorize_url(state: str) -> str:
    if mock_mode():
        return f"/mock-hrms?{urlencode({'state': state})}"
    q = urlencode({"response_type": "code", "client_id": cfg("HRMS_CLIENT_ID"),
                   "redirect_uri": cfg("HRMS_CALLBACK_URL"), "scope": "openid profile employee",
                   "state": state})
    return f"{cfg('HRMS_SSO_URL').rstrip('/')}/oauth/authorize?{q}"


def sign_id_token(emp: dict) -> str:
    """Used by the mock HRMS only — production tokens are signed by hrms.thi.web.id."""
    payload = {k: emp[k] for k in ("employee_id", "full_name", "email", "unit", "position", "role", "is_active")}
    payload.update({"sub": emp["employee_id"], "iss": ISSUER, "aud": cfg("HRMS_CLIENT_ID"),
                    "iat": now_utc(), "exp": now_utc() + timedelta(minutes=5)})
    return jwt.encode(payload, cfg("HRMS_JWT_SECRET"), algorithm="HS256")


async def create_mock_code(emp: dict) -> str:
    code = secrets.token_urlsafe(24)
    await db.mock_codes.insert_one({"code": code, "id_token": sign_id_token(emp),
                                    "expires_at": now_utc() + timedelta(minutes=2)})
    return code


async def exchange_code(code: str) -> str:
    if mock_mode():
        doc = await db.mock_codes.find_one_and_delete({"code": code})
        if not doc or _aware(doc["expires_at"]) < now_utc():
            raise ValueError("invalid code")
        return doc["id_token"]
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(f"{cfg('HRMS_SSO_URL').rstrip('/')}/oauth/token", data={
            "grant_type": "authorization_code", "code": code, "redirect_uri": cfg("HRMS_CALLBACK_URL"),
            "client_id": cfg("HRMS_CLIENT_ID"), "client_secret": cfg("HRMS_CLIENT_SECRET")})
        resp.raise_for_status()
        return resp.json()["id_token"]


def verify_id_token(token: str) -> dict:
    claims = jwt.decode(token, cfg("HRMS_JWT_SECRET"), algorithms=["HS256"],
                        audience=cfg("HRMS_CLIENT_ID"), issuer=ISSUER)
    if claims.get("unit") not in UNITS or claims.get("role") not in ("guru", "admin", "superadmin"):
        raise ValueError("invalid claims")
    if claims.get("role") == "admin":
        claims["role"] = "superadmin"
    return claims


async def provision_user(claims: dict) -> dict:
    """Just-in-time provisioning: create on first login, sync unit/jabatan/role on later logins."""
    fields = {k: claims[k] for k in ("full_name", "email", "unit", "position", "role")}
    fields["role"] = "superadmin" if fields["role"] in ("admin", "superadmin") else "guru"
    fields["email"] = str(fields["email"]).strip().lower()
    fields["is_active"] = bool(claims.get("is_active", False))
    existing = await db.users.find_one({"employee_id": claims["employee_id"]})
    if existing:
        await db.users.update_one({"id": existing["id"]}, {"$set": {**fields, "updated_at": now_utc()}})
        user_id = existing["id"]
    else:
        user_id = secrets.token_hex(16)
        await db.users.insert_one({"id": user_id, "employee_id": claims["employee_id"], **fields,
                                   "created_at": now_utc(), "updated_at": now_utc(), "last_login_at": None})
    await db.hrms_directory.update_one({"employee_id": claims["employee_id"]}, {"$set": {"provisioned": True}})
    return await db.users.find_one({"id": user_id}, {"_id": 0})
