"""Google Drive upload for assignment files, acting as the school's own Google account (Google One).

Service accounts cannot upload into a personal (non-Workspace) Drive, so this uses the IT team's
OAuth client + a one-time offline refresh token of the school account. Configure (secure card):
  GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN
  GOOGLE_DRIVE_FOLDER_ID (optional: when empty the app creates a "LMS THI - Tugas Guru" folder itself,
  which also works with the narrow drive.file scope)
Until the three credentials are set, uploads fall back to local application storage (routers/learning.py).
"""
import asyncio
import json
import os
import time

import httpx

from lib.db import db
from services.integration_config import get_setting

TOKEN_URL = "https://oauth2.googleapis.com/token"
FILES_URL = "https://www.googleapis.com/drive/v3/files"
UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
FOLDER_NAME = "LMS THI - Tugas Guru"


class DriveError(Exception):
    """Carries a short, user-safe reason (never a token or raw provider body)."""


def _env(name: str) -> str:
    return get_setting(name)


def drive_configured() -> bool:
    return all(_env(k) for k in ("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_DRIVE_REFRESH_TOKEN"))


class _Token:
    value: str | None = None
    expires_at: float = 0.0
    lock = asyncio.Lock()


def reset_token_cache() -> None:
    _Token.value = None
    _Token.expires_at = 0.0


async def _access_token(client: httpx.AsyncClient, force: bool = False) -> str:
    if not force and _Token.value and time.time() < _Token.expires_at - 60:
        return _Token.value
    async with _Token.lock:
        if not force and _Token.value and time.time() < _Token.expires_at - 60:
            return _Token.value
        resp = await client.post(TOKEN_URL, data={
            "client_id": _env("GOOGLE_OAUTH_CLIENT_ID"), "client_secret": _env("GOOGLE_OAUTH_CLIENT_SECRET"),
            "refresh_token": _env("GOOGLE_DRIVE_REFRESH_TOKEN"), "grant_type": "refresh_token"})
        if resp.status_code != 200:
            try:
                err = resp.json().get("error", "unknown")
            except ValueError:
                err = "unknown"
            raise DriveError(f"Refresh token ditolak Google ({err}). Minta tim IT membuat refresh token baru."
                             if err == "invalid_grant" else f"Gagal mengambil token Google ({err}).")
        payload = resp.json()
        _Token.value = payload["access_token"]
        _Token.expires_at = time.time() + int(payload.get("expires_in", 3600))
        return _Token.value


async def _request(client: httpx.AsyncClient, method: str, url: str, headers: dict | None = None, **kw) -> httpx.Response:
    """One automatic retry with a fresh access token on 401."""
    resp: httpx.Response | None = None
    for attempt in range(2):
        token = await _access_token(client, force=attempt == 1)
        resp = await client.request(method, url, headers={**(headers or {}), "Authorization": f"Bearer {token}"}, **kw)
        if resp.status_code != 401:
            break
    return resp  # type: ignore[return-value]


def _reason(resp: httpx.Response) -> str:
    try:
        err = resp.json().get("error", {})
        return (err.get("errors") or [{}])[0].get("reason") or err.get("message") or str(resp.status_code)
    except ValueError:
        return str(resp.status_code)


async def _folder_id(client: httpx.AsyncClient) -> str:
    if _env("GOOGLE_DRIVE_FOLDER_ID"):
        return _env("GOOGLE_DRIVE_FOLDER_ID")
    doc = await db.settings.find_one({"key": "drive_folder_id"})
    if doc:
        return doc["value"]
    resp = await _request(client, "POST", FILES_URL, params={"fields": "id"},
                          json={"name": FOLDER_NAME, "mimeType": "application/vnd.google-apps.folder"})
    if resp.status_code != 200:
        raise DriveError(f"Gagal membuat folder Drive ({_reason(resp)}).")
    folder = resp.json()["id"]
    await db.settings.update_one({"key": "drive_folder_id"}, {"$set": {"value": folder}}, upsert=True)
    return folder


async def upload_to_drive(filename: str, data: bytes, content_type: str) -> dict:
    """Resumable upload (works for any size up to our 15 MB cap). Returns {"id", "webViewLink"}."""
    async with httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15)) as client:
        folder = await _folder_id(client)
        init = await _request(client, "POST", UPLOAD_URL,
                              params={"uploadType": "resumable", "fields": "id,webViewLink"},
                              headers={"Content-Type": "application/json; charset=UTF-8",
                                       "X-Upload-Content-Type": content_type,
                                       "X-Upload-Content-Length": str(len(data))},
                              content=json.dumps({"name": filename, "parents": [folder]}))
        if init.status_code != 200 or "location" not in init.headers:
            raise DriveError(f"Drive menolak upload ({_reason(init)}).")
        put = await client.put(init.headers["location"], content=data, headers={"Content-Type": content_type})
        if put.status_code not in (200, 201):
            raise DriveError(f"Upload ke Drive gagal ({_reason(put)}).")
        return put.json()


async def download_from_drive(file_id: str) -> tuple[bytes, str]:
    """Download file bytes from Google Drive using the configured school account."""
    async with httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15)) as client:
        resp = await _request(client, "GET", f"{FILES_URL}/{file_id}", params={"alt": "media"})
        if resp.status_code != 200:
            raise DriveError(f"Gagal mengunduh berkas dari Drive ({_reason(resp)}).")
        return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


async def check_drive() -> dict:
    """Admin health check: token refresh + destination folder reachable. Never returns secrets."""
    if not drive_configured():
        return {"ok": False, "message": "Kredensial Google Drive belum diisi."}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            folder = await _folder_id(client)
            resp = await _request(client, "GET", f"{FILES_URL}/{folder}", params={"fields": "id,name,webViewLink"})
            if resp.status_code != 200:
                return {"ok": False, "message": f"Folder tujuan tidak dapat diakses ({_reason(resp)})."}
            meta = resp.json()
            return {"ok": True, "message": f"Tersambung ke folder \"{meta.get('name')}\".", "folder_link": meta.get("webViewLink")}
    except DriveError as exc:
        return {"ok": False, "message": str(exc)}
    except httpx.HTTPError:
        return {"ok": False, "message": "Google Drive tidak dapat dihubungi, coba lagi."}
