"""Outgoing email: the school's own Gmail SMTP when configured, else Emergent managed email.

SMTP: only SMTP_APP_PASSWORD (Gmail App Password, requires 2-Step Verification) is needed; SMTP_HOST/PORT/USER/
FROM_EMAIL default to smtp.gmail.com:587 and ypitunasharapanilahi@gmail.com and can be overridden by env. Gmail personal limit ≈500 messages / 24h.
Managed fallback sends from hey@emergentagent.com with reply-to the school inbox (≈10 sends / 10 min).
"""
import asyncio
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

import httpx

from email_guard import _assert_safe_email

logger = logging.getLogger(__name__)
EMAIL_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
EMAIL_FROM_NAME = "LMS THI"
EMAIL_REPLY_TO = "ypitunasharapanilahi@gmail.com"
BILLING_CODES = ("insufficient_credits", "integration_disabled", "daily_limit_reached")
SMTP_KEYS = ("SMTP_APP_PASSWORD",)  # the only secret; the rest default to the school's Gmail below
SMTP_DEFAULTS = {"SMTP_HOST": "smtp.gmail.com", "SMTP_PORT": "587", "SMTP_USER": EMAIL_REPLY_TO, "SMTP_FROM_EMAIL": EMAIL_REPLY_TO}


class EmailError(Exception):
    """Short, user-safe reason; never contains credentials."""


class EmailPaused(EmailError):
    """Owner-side state (credits / daily limit / disabled): stop the batch instead of retrying."""


def _env(name: str) -> str:
    return (os.environ.get(name) or "").strip() or SMTP_DEFAULTS.get(name, "")


def smtp_configured() -> bool:
    return all(_env(k) for k in SMTP_KEYS)


def email_mode() -> str:
    return "smtp" if smtp_configured() else "managed"


def _send_smtp(to: str, subject: str, html: str) -> None:
    if any(c in to + subject for c in "\r\n"):
        raise EmailError("Header email tidak valid")
    msg = EmailMessage()
    msg["From"] = formataddr((EMAIL_FROM_NAME, _env("SMTP_FROM_EMAIL")))
    msg["To"] = to
    msg["Reply-To"] = EMAIL_REPLY_TO
    msg["Subject"] = subject
    msg.set_content("Buka email ini dengan aplikasi yang mendukung HTML untuk melihat pengingat LMS THI.")
    msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    port = int(_env("SMTP_PORT") or "587")
    try:
        if port == 465:
            with smtplib.SMTP_SSL(_env("SMTP_HOST"), port, context=ctx, timeout=30) as s:
                s.login(_env("SMTP_USER"), _env("SMTP_APP_PASSWORD"))
                s.send_message(msg)
        else:
            with smtplib.SMTP(_env("SMTP_HOST"), port, timeout=30) as s:
                s.ehlo()
                s.starttls(context=ctx)
                s.ehlo()
                s.login(_env("SMTP_USER"), _env("SMTP_APP_PASSWORD"))
                s.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        raise EmailError("Login SMTP ditolak Gmail (535). Pastikan memakai App Password dan 2-Step Verification aktif.")
    except (smtplib.SMTPException, OSError) as exc:
        logger.error("SMTP send failed: %s", type(exc).__name__)
        raise EmailError("Server SMTP tidak menerima email, coba lagi nanti.")


async def _send_managed(to: str, subject: str, html: str, idempotency_key: str | None) -> None:
    key = os.environ.get("EMERGENT_EMAIL_KEY")
    if not key:
        raise EmailError("Email belum dikonfigurasi")
    payload = {"to": [to], "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME,
               "contact_email": EMAIL_REPLY_TO}
    if idempotency_key:
        payload["idempotency_key"] = idempotency_key
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{EMAIL_BASE.rstrip('/')}/api/v1/email/send", headers={"X-Email-Key": key}, json=payload)
    if resp.status_code == 202:
        return
    try:
        err = resp.json()
    except ValueError:
        err = {}
    if err.get("code") in BILLING_CODES:
        logger.warning("Email paused: %s: %s", err.get("code"), err.get("message", ""))
        raise EmailPaused("Layanan email sementara tidak tersedia (kredit/limit harian akun Emergent)")
    if resp.status_code == 422:
        raise EmailError("Alamat email penerima tidak dapat dikirimi")
    if resp.status_code == 429:
        raise EmailError("Terlalu banyak email, coba lagi beberapa menit lagi")
    logger.error("Managed email failed: %s", resp.status_code)
    raise EmailError("Gagal mengirim email")


async def send_email(*, to: str, subject: str, html: str, idempotency_key: str | None = None) -> str:
    """`html` always comes from a server-side template; `to` from server-side records (G4)."""
    _assert_safe_email(subject, html)
    if smtp_configured():
        await asyncio.to_thread(_send_smtp, to, subject, html)
        return "smtp"
    await _send_managed(to, subject, html, idempotency_key)
    return "managed"
