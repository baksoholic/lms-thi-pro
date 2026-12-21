"""Startup bootstrap for the default Super Admin account."""
import logging
import os

from lib.auth import hash_password
from lib.db import db
from models.schemas import new_id, now_utc

logger = logging.getLogger(__name__)


async def run_migrations_and_bootstrap() -> None:
    """Ensure the configured Super Admin account exists with a valid bcrypt password hash."""
    email = (os.environ.get("SUPERADMIN_EMAIL") or "").strip().lower()
    password = os.environ.get("SUPERADMIN_PASSWORD") or ""
    full_name = (os.environ.get("SUPERADMIN_NAME") or "Super Admin LMS THI").strip()
    reset_pw = (os.environ.get("SUPERADMIN_RESET_PASSWORD") or "false").strip().lower() in ("1", "true", "yes")
    if not email:
        return

    existing = await db.users.find_one({"email": email})
    if existing:
        updates: dict = {"role": "superadmin", "is_active": True, "updated_at": now_utc()}
        if password and (reset_pw or not existing.get("password_hash")):
            updates["password_hash"] = hash_password(password)
        await db.users.update_one({"id": existing["id"]}, {"$set": updates})
        logger.info("Super Admin account verified: %s", email)
    elif password:
        user_id = new_id()
        await db.users.insert_one({
            "id": user_id,
            "employee_id": "THI-SA-001",
            "full_name": full_name,
            "email": email,
            "unit": "SDIT",
            "position": "Super Admin Yayasan",
            "role": "superadmin",
            "is_active": True,
            "password_hash": hash_password(password),
            "created_at": now_utc(),
            "updated_at": now_utc(),
            "last_login_at": None,
        })
        logger.info("Super Admin account created: %s", email)
