"""Real-time-ish online presence tracking (heartbeat + online user list)."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends

from lib.auth import current_user
from lib.db import db
from models.schemas import OnlineUserOut, OnlineUsersOut, PresenceHeartbeatIn

router = APIRouter(prefix="/presence", tags=["presence"])

ONLINE_WINDOW_SECONDS = 45


async def _fetch_online_users() -> OnlineUsersOut:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=ONLINE_WINDOW_SECONDS)
    cursor = db.user_presence.find(
        {"last_seen_at": {"$gte": cutoff}},
        {"_id": 0},
    ).sort("last_seen_at", -1)
    docs = await cursor.to_list(length=200)
    users = [OnlineUserOut(**doc) for doc in docs]
    return OnlineUsersOut(total=len(users), users=users)


@router.post("/heartbeat", response_model=OnlineUsersOut)
async def heartbeat(body: PresenceHeartbeatIn | None = None, user: dict = Depends(current_user)):
    now = datetime.now(timezone.utc)
    page_path = (body.page_path if body else "")[:160].strip()
    page_label = (body.page_label if body else "")[:80].strip()
    await db.user_presence.update_one(
        {"user_id": user["id"]},
        {
            "$set": {
                "user_id": user["id"],
                "full_name": user["full_name"],
                "role": user["role"],
                "unit": user.get("unit", ""),
                "position": user.get("position", ""),
                "page_path": page_path,
                "page_label": page_label,
                "last_seen_at": now,
            }
        },
        upsert=True,
    )
    return await _fetch_online_users()


@router.get("/online", response_model=OnlineUsersOut)
async def get_online_users(_: dict = Depends(current_user)):
    return await _fetch_online_users()


@router.post("/offline")
async def mark_offline(user: dict = Depends(current_user)):
    await db.user_presence.delete_one({"user_id": user["id"]})
    return {"ok": True}
