"""HRMS THI SSO (hrms.thi.web.id): OAuth2 authorization-code flow returning a signed id_token (JWT)."""
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
import jwt

from lib.bootstrap import ensure_unit_exists
from lib.db import db
from models.schemas import now_utc
from services.integration_config import get_setting

ISSUER = "hrms.thi.web.id"
PLACEHOLDER_PREFIXES = ("change-me", "dev-only")


def cfg(name: str, default: str = "") -> str:
    return get_setting(name, default)


def sso_configured() -> bool:
    url = cfg("HRMS_SSO_URL")
    cid = cfg("HRMS_CLIENT_ID")
    secret = cfg("HRMS_CLIENT_SECRET")
    jwt_sec = cfg("HRMS_JWT_SECRET")
    cb = cfg("HRMS_CALLBACK_URL")
    if not (url and cid and secret and jwt_sec and cb):
        return False
    if cid in ("lms-thi-client", "lms-thi-local-dev", "lms-thi-prod") and secret == "":
        return False
    return not any(v.startswith(PLACEHOLDER_PREFIXES) for v in (secret, jwt_sec))


async def create_state() -> str:
    state = secrets.token_urlsafe(24)
    await db.oauth_states.insert_one({"state": state, "created_at": now_utc(),
                                      "expires_at": now_utc() + timedelta(minutes=10)})
    return state


async def consume_state(state: str, cookie_state: str | None) -> bool:
    """Anti-CSRF: query state must equal the HttpOnly cookie AND exist (one-time) in the DB."""
    if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
        return False
    doc = await db.oauth_states.find_one_and_delete({"state": state})
    return bool(doc) and _aware(doc["expires_at"]) > now_utc()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def authorize_url(state: str) -> str:
    q = urlencode({"response_type": "code", "client_id": cfg("HRMS_CLIENT_ID"),
                   "redirect_uri": cfg("HRMS_CALLBACK_URL"), "scope": "openid profile employee",
                   "state": state})
    return f"{cfg('HRMS_SSO_URL').rstrip('/')}/oauth/authorize?{q}"


async def exchange_code(code: str) -> str:
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(f"{cfg('HRMS_SSO_URL').rstrip('/')}/oauth/token", data={
            "grant_type": "authorization_code", "code": code, "redirect_uri": cfg("HRMS_CALLBACK_URL"),
            "client_id": cfg("HRMS_CLIENT_ID"), "client_secret": cfg("HRMS_CLIENT_SECRET")})
        resp.raise_for_status()
        return resp.json()["id_token"]


def verify_id_token(token: str) -> dict:
    claims = jwt.decode(token, cfg("HRMS_JWT_SECRET"), algorithms=["HS256"],
                        audience=cfg("HRMS_CLIENT_ID"), issuer=ISSUER)
    if not str(claims.get("unit") or "").strip() or claims.get("role") not in ("guru", "fasilitator", "viewer", "admin", "superadmin"):
        raise ValueError("invalid claims")
    return claims


async def provision_user(claims: dict) -> dict:
    """Just-in-time provisioning: create on first login; on later logins sync profile without overwriting LMS role."""
    profile_fields = {k: claims[k] for k in ("full_name", "email", "unit", "position")}
    profile_fields["email"] = str(profile_fields["email"]).strip().lower()
    profile_fields["unit"] = str(profile_fields["unit"]).strip().upper()
    profile_fields["is_active"] = bool(claims.get("is_active", False))
    await ensure_unit_exists(profile_fields["unit"], source="hrms")
    existing = await db.users.find_one({"employee_id": claims["employee_id"]})
    if not existing:
        existing = await db.users.find_one({"email": profile_fields["email"]})
    if existing:
        await db.users.update_one(
            {"id": existing["id"]},
            {"$set": {**profile_fields, "employee_id": claims["employee_id"], "updated_at": now_utc()}},
        )
        user_id = existing["id"]
    else:
        user_id = secrets.token_hex(16)
        await db.users.insert_one({
            "id": user_id,
            "employee_id": claims["employee_id"],
            **profile_fields,
            "role": claims["role"],
            "created_at": now_utc(),
            "updated_at": now_utc(),
            "last_login_at": None,
        })
    await db.hrms_directory.update_one({"employee_id": claims["employee_id"]}, {"$set": {"provisioned": True}})
    return await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
