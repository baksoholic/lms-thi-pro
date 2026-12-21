import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse

from lib.auth import STATE_COOKIE, cookie_secure, create_session, current_user, destroy_session, verify_password
from lib.db import db
from models.schemas import AuthConfig, HrmsEmployee, MockAuthorizeIn, PasswordLoginIn, RedirectOut, User, now_utc
from services import hrms_sso
from services.drive import drive_configured

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


@router.get("/config", response_model=AuthConfig)
async def auth_config():
    return AuthConfig(
        mock_mode=hrms_sso.mock_mode(),
        hrms_url=hrms_sso.cfg("HRMS_SSO_URL"),
        password_login_enabled=True,
        drive_enabled=drive_configured(),
    )


@router.post("/login", response_model=User)
async def password_login(body: PasswordLoginIn, response: Response):
    """Email + password sign-in (used primarily by Super Admin)."""
    email = body.email.strip().lower()
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not verify_password(body.password, user.get("password_hash")):
        raise HTTPException(401, "Email atau kata sandi salah")
    if not user.get("is_active", False):
        raise HTTPException(403, "Akun ini berstatus tidak aktif")
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login_at": now_utc()}})
    await create_session(response, user["id"])
    user.pop("password_hash", None)
    return User(**user)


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
