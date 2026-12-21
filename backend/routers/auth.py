import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse

from lib.auth import STATE_COOKIE, cookie_secure, create_session, current_user, destroy_session
from lib.db import db
from models.schemas import AuthConfig, GoogleSessionIn, HrmsEmployee, MockAuthorizeIn, RedirectOut, User, now_utc
from services import hrms_sso
from services.drive import drive_configured
from services.google_admin import find_admin, google_email

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


def google_login_enabled() -> bool:
    return hrms_sso.cfg("GOOGLE_ADMIN_LOGIN_ENABLED", "false").lower() in ("1", "true", "yes")


@router.get("/config", response_model=AuthConfig)
async def auth_config():
    return AuthConfig(mock_mode=hrms_sso.mock_mode(), hrms_url=hrms_sso.cfg("HRMS_SSO_URL"),
                      google_enabled=google_login_enabled(), drive_enabled=drive_configured())


@router.post("/google/session", response_model=User)
async def google_admin_session(body: GoogleSessionIn, response: Response):
    """Backup admin login: exchange the one-time Emergent Google session_id, admit active LMS admins only."""
    if not google_login_enabled():
        raise HTTPException(404, "Login Google cadangan nonaktif di mode lokal")
    try:
        email = await google_email(body.session_id)
    except Exception as exc:
        logger.warning("Google session exchange failed: %s", exc)
        raise HTTPException(503, "Layanan login Google sedang tidak tersedia, coba lagi")
    if not email:
        raise HTTPException(401, "Sesi Google tidak valid atau kedaluwarsa, ulangi login")
    admin = await find_admin(email)
    if not admin:
        raise HTTPException(403, f"Email {email} tidak terdaftar sebagai admin LMS THI")
    if not admin.get("is_active", False):
        raise HTTPException(403, "Akun admin ini berstatus tidak aktif di HRMS THI")
    await db.users.update_one({"id": admin["id"]}, {"$set": {"last_login_at": now_utc()}})
    await create_session(response, admin["id"])
    return User(**admin)


@router.get("/hrms/login")
async def hrms_login():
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
    return resp


@router.get("/hrms/mock/directory", response_model=list[HrmsEmployee])
async def mock_directory():
    if not hrms_sso.mock_mode():
        raise HTTPException(404, "Mock SSO nonaktif")
    return await db.hrms_directory.find({}, {"_id": 0}).sort([("role", 1), ("unit", 1)]).to_list(200)


@router.post("/hrms/mock/authorize", response_model=RedirectOut)
async def mock_authorize(body: MockAuthorizeIn):
    if not hrms_sso.mock_mode():
        raise HTTPException(404, "Mock SSO nonaktif")
    if not await hrms_sso.state_exists(body.state):
        raise HTTPException(400, "State tidak valid atau kedaluwarsa, ulangi login")
    emp = await db.hrms_directory.find_one({"employee_id": body.employee_id}, {"_id": 0})
    if not emp:
        raise HTTPException(404, "Pegawai tidak ditemukan di HRMS")
    code = await hrms_sso.create_mock_code(emp)
    return RedirectOut(redirect_url=f"/api/auth/hrms/callback?code={code}&state={body.state}")


@router.get("/me", response_model=User)
async def me(user: dict = Depends(current_user)):
    return User(**user)


@router.post("/logout")
async def logout(request: Request, response: Response):
    await destroy_session(request, response)
    return {"ok": True}
