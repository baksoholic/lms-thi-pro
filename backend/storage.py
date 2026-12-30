"""Local filesystem object storage adapter and bounded upload reader for LMS THI."""
import mimetypes
import os
from pathlib import Path

from fastapi import HTTPException, UploadFile

APP_NAME = "lms-thi"
_UPLOAD_CHUNK_BYTES = 64 * 1024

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


async def read_upload_limited(file: UploadFile, max_bytes: int, empty_msg: str, too_large_msg: str,
                              too_large_status: int = 413) -> bytes:
    """Read an UploadFile in chunks and abort immediately if it exceeds max_bytes."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(_UPLOAD_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(too_large_status, too_large_msg)
        chunks.append(chunk)
    if total == 0:
        raise HTTPException(400, empty_msg)
    return b"".join(chunks)


def validate_magic_bytes(data: bytes, expected_ext: str) -> bool:
    """Verify file header magic bytes match the expected extension."""
    ext = expected_ext.lower().lstrip(".")
    if ext == "pdf":
        return data.startswith(b"%PDF-")
    if ext == "png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in ("jpg", "jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == "gif":
        return data.startswith((b"GIF87a", b"GIF89a"))
    if ext == "webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext in ("zip", "docx", "pptx", "xlsx"):
        return data.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"))
    return False


def sanitize_download_filename(filename: str | None, fallback: str = "file") -> str:
    """Strip CR/LF, quotes, path separators, and semicolons for Content-Disposition."""
    cleaned = (filename or "").replace("\r", "").replace("\n", "").replace('"', "").replace(";", "")
    cleaned = cleaned.replace("/", "_").replace("\\", "_").strip()
    return cleaned or fallback
