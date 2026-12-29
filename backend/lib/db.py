"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url, tz_aware=True)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("id", ASCENDING)], name="id", unique=True),
              IndexModel([("employee_id", ASCENDING)], name="employee_id", unique=True),
              IndexModel([("email", ASCENDING)], name="email", unique=True),
              IndexModel([("role", ASCENDING), ("unit", ASCENDING)], name="role_unit")],
    "hrms_directory": [IndexModel([("employee_id", ASCENDING)], name="employee_id", unique=True)],
    "sessions": [IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
                 IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0)],
    "oauth_states": [IndexModel([("state", ASCENDING)], name="state", unique=True),
                     IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0)],
    "mock_codes": [IndexModel([("code", ASCENDING)], name="code", unique=True),
                   IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0)],
    "courses": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                IndexModel([("is_active", ASCENDING), ("units", ASCENDING)], name="active_units")],
    "units": [IndexModel([("id", ASCENDING)], name="id", unique=True),
              IndexModel([("code", ASCENDING)], name="code", unique=True)],
    "module_progress": [IndexModel([("user_id", ASCENDING), ("course_id", ASCENDING), ("module_id", ASCENDING)],
                                   name="user_course_module", unique=True)],
    "submissions": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                    IndexModel([("user_id", ASCENDING), ("course_id", ASCENDING), ("module_id", ASCENDING)], name="user_course_module"),
                    IndexModel([("status", ASCENDING), ("submitted_at", DESCENDING)], name="status_submitted")],
    "quiz_attempts": [IndexModel([("user_id", ASCENDING), ("course_id", ASCENDING), ("module_id", ASCENDING)], name="user_course_module")],
    "final_attempts": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                       IndexModel([("user_id", ASCENDING), ("started_at", ASCENDING)], name="user_started")],
    "certificates": [IndexModel([("serial", ASCENDING)], name="serial", unique=True),
                     IndexModel([("user_id", ASCENDING), ("course_id", ASCENDING)], name="user_course", unique=True)],
    "offline_trainings": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                          IndexModel([("created_at", DESCENDING)], name="created_at")],
    "activities": [IndexModel([("user_id", ASCENDING), ("at", DESCENDING)], name="user_at")],
    "user_presence": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
                      IndexModel([("last_seen_at", ASCENDING)], name="ttl", expireAfterSeconds=180)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
