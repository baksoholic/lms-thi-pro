"""Session handling & password hashing (opaque HttpOnly cookie + bcrypt passwords)."""
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
from fastapi import Depends, HTTPException, Request, Response

from lib.db import db

SESSION_COOKIE = "lms_session"
STATE_COOKIE = "hrms_oauth_state"


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str | None) -> bool:
    if not plain or not hashed:
        return False
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def cookie_secure() -> bool:
    return (os.environ.get("COOKIE_SECURE") or "true").strip().lower() not in ("0", "false", "no")


async def create_session(response: Response, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    hours = int(os.environ.get("SESSION_TTL_HOURS", "8"))
    expires = datetime.now(timezone.utc) + timedelta(hours=hours)
    await db.sessions.insert_one({"token_hash": _hash(token), "user_id": user_id, "expires_at": expires})
    response.set_cookie(SESSION_COOKIE, token, max_age=hours * 3600, httponly=True,
                        secure=cookie_secure(), samesite="lax", path="/")


async def destroy_session(request: Request, response: Response) -> None:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        session = await db.sessions.find_one_and_delete({"token_hash": _hash(token)})
        if session and session.get("user_id"):
            await db.user_presence.delete_one({"user_id": session["user_id"]})
    response.delete_cookie(SESSION_COOKIE, path="/", secure=cookie_secure(), httponly=True, samesite="lax")


async def revoke_other_sessions(request: Request, user_id: str) -> None:
    """Invalidate all other active sessions for this user (e.g. after password change)."""
    token = request.cookies.get(SESSION_COOKIE)
    flt: dict = {"user_id": user_id}
    if token:
        flt["token_hash"] = {"$ne": _hash(token)}
    await db.sessions.delete_many(flt)


def serialize_user(doc: dict) -> dict:
    """Strip password_hash and expose safe account-security flags."""
    out = {k: v for k, v in doc.items() if k != "password_hash"}
    out["has_password"] = bool(doc.get("password_hash"))
    return out


async def current_user(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(401, "Belum masuk")
    session = await db.sessions.find_one({"token_hash": _hash(token)})
    if not session or _aware(session["expires_at"]) < datetime.now(timezone.utc):
        raise HTTPException(401, "Sesi berakhir")
    user = await db.users.find_one({"id": session["user_id"]}, {"_id": 0})
    if not user or not user.get("is_active", False):
        raise HTTPException(403, "Akun tidak aktif")
    return serialize_user(user)


async def require_analytics(user: dict = Depends(current_user)) -> dict:
    if user["role"] not in ("fasilitator", "viewer", "admin", "superadmin"):
        raise HTTPException(403, "Khusus fasilitator, viewer, admin, atau super admin")
    return user


async def require_course_manager(user: dict = Depends(current_user)) -> dict:
    if user["role"] not in ("fasilitator", "admin", "superadmin"):
        raise HTTPException(403, "Khusus fasilitator, admin, atau super admin")
    return user


async def require_admin(user: dict = Depends(current_user)) -> dict:
    if user["role"] not in ("admin", "superadmin"):
        raise HTTPException(403, "Khusus admin atau super admin")
    return user


async def require_superadmin(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "superadmin":
        raise HTTPException(403, "Khusus super admin")
    return user
