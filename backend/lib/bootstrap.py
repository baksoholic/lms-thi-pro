"""Startup bootstrap for the default Super Admin account."""
import logging
import os

from lib.auth import hash_password
from lib.db import db
from models.schemas import DEFAULT_UNITS, new_id, now_utc

logger = logging.getLogger(__name__)


async def ensure_default_units() -> None:
    if await db.units.count_documents({}) > 0:
        return
    for idx, code in enumerate(DEFAULT_UNITS, start=1):
        await db.units.insert_one({
            "id": new_id(),
            "code": code,
            "name": code,
            "is_active": True,
            "order": idx,
            "created_at": now_utc(),
        })
    logger.info("Seeded default units: %s", ", ".join(DEFAULT_UNITS))


async def ensure_unit_exists(code: str, name: str | None = None, source: str = "hrms") -> None:
    """Ensure a unit code (e.g. from HRMS) exists in db.units."""
    clean_code = (code or "").strip().upper()
    if not clean_code:
        return
    existing = await db.units.find_one({"code": clean_code})
    if existing:
        if source == "hrms" and (not existing.get("is_active", True) or (name and name.strip() and existing.get("name") == clean_code)):
            await db.units.update_one(
                {"code": clean_code},
                {"$set": {"is_active": True, "name": (name or existing.get("name") or clean_code).strip(), "updated_at": now_utc()}},
            )
        return
    count = await db.units.count_documents({})
    await db.units.insert_one({
        "id": new_id(),
        "code": clean_code,
        "name": (name or clean_code).strip(),
        "is_active": True,
        "order": count + 1,
        "source": source,
        "created_at": now_utc(),
    })


async def migrate_legacy_branding() -> None:
    """One-time migration from legacy default 'LMS THI' branding to 'THI Learning Ecosystem'."""
    doc = await db.settings.find_one({"key": "certificate"})
    if not doc or doc.get("branding_ecosystem_migrated"):
        return
    updates: dict = {"branding_ecosystem_migrated": True}
    if (doc.get("app_name") or "").strip() == "LMS THI":
        updates["app_name"] = "THI Learning Ecosystem"
    if (doc.get("app_subtitle") or "").strip() == "Learning Excellence":
        updates["app_subtitle"] = "YPI Tunas Harapan Ilahi"
    if (doc.get("cert_header_text") or "").strip() == "YAYASAN PENDIDIKAN ISLAM TUNAS HARAPAN ILAHI · THE THI LEARNING EXCELLENCE SYSTEM":
        updates["cert_header_text"] = "YAYASAN PENDIDIKAN ISLAM TUNAS HARAPAN ILAHI · THI LEARNING ECOSYSTEM"
    await db.settings.update_one({"key": "certificate"}, {"$set": updates})


async def run_migrations_and_bootstrap() -> None:
    """Ensure default master units, role migrations, and the configured Super Admin account exist."""
    await ensure_default_units()
    await migrate_legacy_branding()
    await db.users.update_many({"role": "trainer"}, {"$set": {"role": "fasilitator"}})
    await db.hrms_directory.update_many({"role": "trainer"}, {"$set": {"role": "fasilitator"}})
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
