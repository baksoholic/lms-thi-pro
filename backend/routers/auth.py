import logging
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse

from lib.auth import (
    STATE_COOKIE,
    cookie_secure,
    create_session,
    current_user,
    destroy_session,
    hash_password,
    revoke_other_sessions,
    serialize_user,
    verify_password,
)
from lib.db import db
from models.schemas import AuthConfig, ChangePasswordIn, PasswordLoginIn, User, now_utc
from services import google_oauth, hrms_sso
from services.drive import drive_configured
from services.progress import log_activity

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)
GOOGLE_STATE_COOKIE = "google_oauth_state"

_LOGIN_WINDOW_SEC = 60.0
_LOGIN_MAX_ATTEMPTS = 10
_login_attempts: dict[str, list[float]] = defaultdict(list)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("cf-connecting-ip") or request.headers.get("x-real-ip") or ""
    if forwarded.strip():
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check_login_rate_limit(key: str) -> None:
    now = time.monotonic()
    recent = [t for t in _login_attempts[key] if now - t < _LOGIN_WINDOW_SEC]
    if len(recent) >= _LOGIN_MAX_ATTEMPTS:
        _login_attempts[key] = recent
        raise HTTPException(429, "Terlalu banyak percobaan login. Coba lagi dalam 1 menit.")
    recent.append(now)
    _login_attempts[key] = recent


@router.get("/config", response_model=AuthConfig)
async def auth_config():
    return AuthConfig(
        hrms_ready=hrms_sso.sso_configured(),
        hrms_url=hrms_sso.cfg("HRMS_SSO_URL"),
        password_login_enabled=True,
        google_login_enabled=google_oauth.google_login_configured(),
        drive_enabled=drive_configured(),
    )


@router.post("/login", response_model=User)
async def password_login(body: PasswordLoginIn, request: Request, response: Response):
    """Email + password sign-in (Super Admin & password-enabled accounts)."""
    email = body.email.strip().lower()
    ip = _client_ip(request)
    _check_login_rate_limit(f"ip:{ip}")
    _check_login_rate_limit(f"email:{email}")
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not verify_password(body.password, user.get("password_hash")):
        raise HTTPException(401, "Email atau kata sandi salah")
    if not user.get("is_active", False):
        raise HTTPException(403, "Akun ini berstatus tidak aktif")
    _login_attempts.pop(f"email:{email}", None)
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login_at": now_utc()}})
    await create_session(response, user["id"])
    await log_activity(user["id"], "auth", "Login menggunakan email & kata sandi")
    return User(**serialize_user(user))


@router.post("/change-password")
async def change_password(body: ChangePasswordIn, request: Request, user: dict = Depends(current_user)):
    """Set or update the signed-in user's password."""
    doc = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if doc.get("password_hash"):
        if not body.current_password or not verify_password(body.current_password, doc.get("password_hash")):
            raise HTTPException(400, "Kata sandi saat ini tidak sesuai")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"password_hash": hash_password(body.new_password), "updated_at": now_utc()}},
    )
    await revoke_other_sessions(request, user["id"])
    await log_activity(user["id"], "security", "Memperbarui kata sandi akun")
    return {"ok": True, "message": "Kata sandi berhasil diperbarui"}


@router.get("/google/login")
async def google_login(request: Request):
    if not google_oauth.google_login_configured():
        return RedirectResponse("/login?error=google_unconfigured", status_code=302)
    state = await google_oauth.create_google_state(purpose="login")
    redirect_uri = google_oauth.google_callback_url(request)
    resp = RedirectResponse(google_oauth.google_authorize_url(state, redirect_uri), status_code=302)
    resp.set_cookie(GOOGLE_STATE_COOKIE, state, max_age=600, httponly=True, secure=cookie_secure(), samesite="lax", path="/api/auth")
    return resp


@router.get("/google/link")
async def google_link(request: Request, user: dict = Depends(current_user)):
    if not google_oauth.google_login_configured():
        return RedirectResponse("/account?google=unconfigured", status_code=302)
    state = await google_oauth.create_google_state(purpose="link", user_id=user["id"])
    redirect_uri = google_oauth.google_callback_url(request)
    resp = RedirectResponse(google_oauth.google_authorize_url(state, redirect_uri, login_hint=user["email"]), status_code=302)
    resp.set_cookie(GOOGLE_STATE_COOKIE, state, max_age=600, httponly=True, secure=cookie_secure(), samesite="lax", path="/api/auth")
    return resp


@router.delete("/google/link")
async def google_unlink(user: dict = Depends(current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$unset": {"google_email": "", "google_verified_at": ""}, "$set": {"updated_at": now_utc()}},
    )
    await log_activity(user["id"], "security", "Melepas tautan akun Google")
    return {"ok": True}


@router.get("/google/callback")
async def google_callback(request: Request, code: str = Query(""), state: str = Query(""), error: str = Query("")):
    def fail(dest: str) -> RedirectResponse:
        r = RedirectResponse(dest, status_code=302)
        r.delete_cookie(GOOGLE_STATE_COOKIE, path="/api/auth", httponly=True, secure=cookie_secure(), samesite="lax")
        return r

    state_doc = await google_oauth.consume_google_state(state, request.cookies.get(GOOGLE_STATE_COOKIE))
    if not state_doc:
        return fail("/login?error=state")
    purpose = state_doc.get("purpose", "login")
    if error or not code:
        return fail("/account?google=cancelled" if purpose == "link" else "/login?error=google_cancelled")
    try:
        info = await google_oauth.exchange_google_code(code, google_oauth.google_callback_url(request))
    except Exception as exc:
        logger.warning("Google OAuth exchange failed: %s", exc)
        return fail("/account?google=failed" if purpose == "link" else "/login?error=google_failed")

    email = (info.get("email") or "").strip().lower()
    if not email or not info.get("email_verified"):
        return fail("/account?google=unverified" if purpose == "link" else "/login?error=google_unverified")

    if purpose == "link":
        uid = state_doc.get("user_id")
        if not uid:
            return fail("/account?google=failed")
        conflict = await db.users.find_one({"google_email": email, "id": {"$ne": uid}}, {"_id": 0, "id": 1})
        if conflict:
            return fail("/account?google=conflict")
        await db.users.update_one(
            {"id": uid},
            {"$set": {"google_email": email, "google_verified_at": now_utc(), "updated_at": now_utc()}},
        )
        await log_activity(uid, "security", f"Memverifikasi akun Google ({email})")
        resp = RedirectResponse("/account?google=linked", status_code=302)
        resp.delete_cookie(GOOGLE_STATE_COOKIE, path="/api/auth", httponly=True, secure=cookie_secure(), samesite="lax")
        return resp

    user = await db.users.find_one({"$or": [{"email": email}, {"google_email": email}]}, {"_id": 0})
    if not user:
        return fail("/login?error=google_not_found")
    if not user.get("is_active", False):
        return fail("/login?error=inactive")

    updates: dict = {"last_login_at": now_utc()}
    if not user.get("google_verified_at"):
        updates["google_email"] = email
        updates["google_verified_at"] = now_utc()
    await db.users.update_one({"id": user["id"]}, {"$set": updates})

    resp = RedirectResponse("/dashboard", status_code=302)
    resp.delete_cookie(GOOGLE_STATE_COOKIE, path="/api/auth", httponly=True, secure=cookie_secure(), samesite="lax")
    await create_session(resp, user["id"])
    await log_activity(user["id"], "auth", f"Login menggunakan Google ({email})")
    return resp


@router.get("/hrms/login")
async def hrms_login():
    if not hrms_sso.sso_configured():
        return RedirectResponse("/login?error=unconfigured", status_code=302)
    state = await hrms_sso.create_state()
    resp = RedirectResponse(hrms_sso.authorize_url(state), status_code=302)
    resp.set_cookie(STATE_COOKIE, state, max_age=600, httponly=True, secure=cookie_secure(), samesite="lax", path="/api/auth")
    return resp


@router.get("/hrms/callback")
async def hrms_callback(request: Request, code: str = Query(""), state: str = Query("")):
    def fail(reason: str) -> RedirectResponse:
        r = RedirectResponse(f"/login?error={reason}", status_code=302)
        r.delete_cookie(STATE_COOKIE, path="/api/auth", httponly=True, secure=cookie_secure(), samesite="lax")
        return r

    if not await hrms_sso.consume_state(state, request.cookies.get(STATE_COOKIE)):
        return fail("state")
    try:
        claims = hrms_sso.verify_id_token(await hrms_sso.exchange_code(code))
    except Exception as exc:
        logger.warning("HRMS token rejected: %s", exc)
        return fail("token")
    user = await hrms_sso.provision_user(claims)
    if not user["is_active"]:
        return fail("inactive")
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login_at": now_utc()}})
    resp = RedirectResponse("/dashboard", status_code=302)
    resp.delete_cookie(STATE_COOKIE, path="/api/auth", httponly=True, secure=cookie_secure(), samesite="lax")
    await create_session(resp, user["id"])
    await log_activity(user["id"], "auth", "Login melalui SSO HRMS THI")
    return resp


@router.get("/me", response_model=User)
async def me(user: dict = Depends(current_user)):
    return User(**user)


@router.post("/logout")
async def logout(request: Request, response: Response):
    await destroy_session(request, response)
    return {"ok": True}
