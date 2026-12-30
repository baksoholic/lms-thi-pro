"""Dynamic integration configuration persisted in MongoDB (db.settings{key: 'integrations'}).

Priority order for every allowed key:
  1. Non-empty value saved in MongoDB by admin (via /admin/integrations)
  2. Environment variable (backend/.env or host secrets)
  3. Caller-provided default
"""
import os
from typing import Any

from lib.db import db
from models.schemas import now_utc

SETTINGS_KEY = "integrations"
PLACEHOLDER_PREFIXES = ("change-me", "dev-only")

HRMS_KEYS = (
    "HRMS_SSO_URL",
    "HRMS_CLIENT_ID",
    "HRMS_CLIENT_SECRET",
    "HRMS_JWT_SECRET",
    "HRMS_CALLBACK_URL",
    "HRMS_EMPLOYEES_SYNC_URL",
    "HRMS_TRAINING_SYNC_URL",
    "HRMS_SYNC_SECRET",
)
DRIVE_KEYS = (
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_DRIVE_REFRESH_TOKEN",
    "GOOGLE_DRIVE_FOLDER_ID",
)
SMTP_KEYS = (
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_FROM_EMAIL",
    "EMAIL_REPLY_TO",
    "SMTP_APP_PASSWORD",
)
ALL_KEYS: tuple[str, ...] = HRMS_KEYS + DRIVE_KEYS + SMTP_KEYS

SECRET_KEYS: frozenset[str] = frozenset({
    "HRMS_CLIENT_SECRET",
    "HRMS_JWT_SECRET",
    "HRMS_SYNC_SECRET",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_DRIVE_REFRESH_TOKEN",
    "SMTP_APP_PASSWORD",
})

# In-memory cache kept in sync on startup and on every admin PUT update.
_cache: dict[str, str] = {}
_updated_at: Any = None


def _clean(val: Any) -> str:
    return str(val).strip() if val is not None else ""


def _is_meaningful(val: str) -> bool:
    return bool(val) and not val.startswith(PLACEHOLDER_PREFIXES)


async def load_integration_config() -> dict[str, str]:
    """Load saved integration overrides from MongoDB into the in-memory cache."""
    global _cache, _updated_at
    doc = await db.settings.find_one({"key": SETTINGS_KEY}, {"_id": 0}) or {}
    raw = doc.get("values") or {}
    _cache = {k: _clean(v) for k, v in raw.items() if k in ALL_KEYS and _clean(v)}
    _updated_at = doc.get("updated_at")
    return _cache


async def save_integration_config(updates: dict[str, str | None], updated_by: str) -> set[str]:
    """Apply partial updates to MongoDB and refresh cache.

    - Key omitted: unchanged
    - Key mapped to non-empty string: saved as DB override
    - Key mapped to "" or None: removed from DB override (falls back to env)

    Returns the set of keys that changed.
    """
    global _cache, _updated_at
    doc = await db.settings.find_one({"key": SETTINGS_KEY}, {"_id": 0}) or {}
    current = {k: _clean(v) for k, v in (doc.get("values") or {}).items() if k in ALL_KEYS and _clean(v)}
    changed: set[str] = set()
    for key, val in updates.items():
        if key not in ALL_KEYS:
            continue
        cleaned = _clean(val)
        if not cleaned:
            if key in current:
                del current[key]
                changed.add(key)
        else:
            if current.get(key) != cleaned:
                current[key] = cleaned
                changed.add(key)
    now = now_utc()
    await db.settings.update_one(
        {"key": SETTINGS_KEY},
        {"$set": {"values": current, "updated_at": now, "updated_by": updated_by}},
        upsert=True,
    )
    _cache = current
    _updated_at = now
    return changed


def get_setting(name: str, default: str = "") -> str:
    """Resolve an integration setting: DB override -> env var -> default."""
    db_val = _cache.get(name, "")
    if db_val:
        return db_val
    env_val = _clean(os.environ.get(name))
    if env_val:
        return env_val
    return default


def setting_meta(name: str) -> dict:
    """Return non-sensitive status metadata for a single key (never returns secret values)."""
    db_val = _cache.get(name, "")
    env_val = _clean(os.environ.get(name))
    if _is_meaningful(db_val):
        source = "db"
        is_set = True
    elif _is_meaningful(env_val):
        source = "env"
        is_set = True
    else:
        source = "none"
        is_set = False
    return {
        "name": name,
        "is_set": is_set,
        "source": source,
        "is_secret": name in SECRET_KEYS,
    }


def public_values() -> dict[str, str]:
    """Return effective values for non-secret keys only."""
    return {k: get_setting(k) for k in ALL_KEYS if k not in SECRET_KEYS}


def last_updated_at():
    return _updated_at
