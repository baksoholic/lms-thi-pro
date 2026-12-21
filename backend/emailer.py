"""Outgoing email via SMTP (default: Gmail SMTP for the school account).

Configure via Super Admin menu (/admin/integrations) or backend/.env:
  SMTP_APP_PASSWORD (required — Gmail App Password with 2-Step Verification)
  SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_FROM_EMAIL / EMAIL_REPLY_TO (optional overrides)
"""
import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from email_guard import _assert_safe_email
from services.integration_config import get_setting

logger = logging.getLogger(__name__)
EMAIL_FROM_NAME = "LMS THI"
EMAIL_REPLY_TO = "ypitunasharapanilahi@gmail.com"
SMTP_KEYS = ("SMTP_APP_PASSWORD",)
SMTP_DEFAULTS = {
    "SMTP_HOST": "smtp.gmail.com",
    "SMTP_PORT": "587",
    "SMTP_USER": EMAIL_REPLY_TO,
    "SMTP_FROM_EMAIL": EMAIL_REPLY_TO,
}


class EmailError(Exception):
    """Short, user-safe reason; never contains credentials."""


class EmailPaused(EmailError):
    """Temporary pause signal to stop the current batch instead of retrying."""


def _env(name: str) -> str:
    return get_setting(name) or SMTP_DEFAULTS.get(name, "")


def reply_to_email() -> str:
    return get_setting("EMAIL_REPLY_TO") or EMAIL_REPLY_TO


def smtp_configured() -> bool:
    return all(_env(k) for k in SMTP_KEYS)


def email_mode() -> str:
    return "smtp" if smtp_configured() else "unconfigured"


def _send_smtp(to: str, subject: str, html: str) -> None:
    if any(c in to + subject for c in "\r\n"):
        raise EmailError("Header email tidak valid")
    msg = EmailMessage()
    msg["From"] = formataddr((EMAIL_FROM_NAME, _env("SMTP_FROM_EMAIL")))
    msg["To"] = to
    msg["Reply-To"] = reply_to_email()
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


async def send_email(*, to: str, subject: str, html: str, idempotency_key: str | None = None) -> str:
    """`html` always comes from a server-side template; `to` from server-side records."""
    _assert_safe_email(subject, html)
    if not smtp_configured():
        raise EmailPaused("SMTP Gmail belum dikonfigurasi. Isi App Password di menu Integrasi.")
    await asyncio.to_thread(_send_smtp, to, subject, html)
    return "smtp"
