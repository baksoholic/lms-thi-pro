"""Local filesystem object storage adapter for LMS THI."""
import mimetypes
import os
from pathlib import Path

APP_NAME = "lms-thi"

LOCAL_DIR = Path(
    (os.environ.get("LOCAL_STORAGE_DIR") or "").strip()
    or (Path(__file__).parent / "uploads")
).resolve()


def _local_path(path: str) -> Path:
    rel = path.lstrip("/\\").replace("\\", "/")
    target = (LOCAL_DIR / rel).resolve()
    if not target.is_relative_to(LOCAL_DIR):
        raise ValueError("Invalid storage path")
    return target


def put_object(path: str, data: bytes, content_type: str) -> dict:
    target = _local_path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    target.with_suffix(target.suffix + ".ctype").write_text(content_type, encoding="utf-8")
    return {"path": path, "storage": "local"}


def get_object(path: str) -> tuple[bytes, str]:
    target = _local_path(path)
    if not target.is_file():
        raise FileNotFoundError(f"Object not found: {path}")
    meta = target.with_suffix(target.suffix + ".ctype")
    if meta.is_file():
        ctype = meta.read_text(encoding="utf-8").strip()
    else:
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    return target.read_bytes(), ctype
