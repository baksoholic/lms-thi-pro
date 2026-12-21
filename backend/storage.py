"""Object storage adapter: Emergent object store in hosted mode, local filesystem fallback for self-hosted/local dev."""
import mimetypes
import os
from pathlib import Path

import requests

# `or`, not a default= argument: the platform sets this to "" when it has no value.
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "lms-thi"

LOCAL_DIR = Path(
    (os.environ.get("LOCAL_STORAGE_DIR") or "").strip()
    or (Path(__file__).parent / "uploads")
).resolve()


def _use_local() -> bool:
    mode = (os.environ.get("STORAGE_BACKEND") or "").strip().lower()
    if mode == "local":
        return True
    if mode == "emergent":
        return False
    return not bool((os.environ.get("EMERGENT_STORAGE_KEY") or "").strip())


def storage_key() -> str:
    key = os.environ.get("EMERGENT_STORAGE_KEY")
    if not key:
        raise RuntimeError("EMERGENT_STORAGE_KEY is not set")
    return key


def _local_path(path: str) -> Path:
    rel = path.lstrip("/\\").replace("\\", "/")
    target = (LOCAL_DIR / rel).resolve()
    if not target.is_relative_to(LOCAL_DIR):
        raise ValueError("Invalid storage path")
    return target


def put_object(path: str, data: bytes, content_type: str) -> dict:
    if _use_local():
        target = _local_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        target.with_suffix(target.suffix + ".ctype").write_text(content_type, encoding="utf-8")
        return {"path": path, "storage": "local"}
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": storage_key(), "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    if _use_local():
        target = _local_path(path)
        if not target.is_file():
            raise FileNotFoundError(f"Object not found: {path}")
        meta = target.with_suffix(target.suffix + ".ctype")
        if meta.is_file():
            ctype = meta.read_text(encoding="utf-8").strip()
        else:
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        return target.read_bytes(), ctype
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": storage_key()},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")
