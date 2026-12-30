"""Print-ready A4 landscape certificate PDF (reportlab) with verification QR and the uploaded signature.

Supports both online course graduation certificates (`source == "online"`)
and offline training certificates (`source == "offline"`).
"""
import io
from datetime import datetime

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

EMERALD = HexColor("#005929")
GOLD = HexColor("#d97706")
INK = HexColor("#0d1f14")
MUTED = HexColor("#3b5c49")
CREAM = HexColor("#fffdf7")
MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]


def _id_date(dt: datetime) -> str:
    return f"{dt.day} {MONTHS[dt.month - 1]} {dt.year}"


def _fmt_hours(hours: float | int | None) -> str:
    if hours is None:
        return "-"
    val = float(hours)
    return str(int(val)) if val.is_integer() else f"{val:g}"


def _fit(c: canvas.Canvas, text: str, font: str, size: float, max_w: float) -> float:
    while size > 10 and c.stringWidth(text, font, size) > max_w:
        size -= 1
    return size


def render_certificate(
    cert: dict,
    settings: dict,
    verify_url: str,
    signature: bytes | None,
    logo: bytes | None = None,
) -> bytes:
    buf = io.BytesIO()
    w, h = landscape(A4)
    c = canvas.Canvas(buf, pagesize=(w, h))
    is_offline = cert.get("source") == "offline"
    c.setTitle(f"Sertifikat {cert['serial']}")
    c.setAuthor("THI Learning Ecosystem — YPI Tunas Harapan Ilahi")

    # background + double frame
    c.setFillColor(CREAM)
    c.rect(0, 0, w, h, stroke=0, fill=1)
    c.setFillColor(EMERALD)
    c.rect(0, h - 14, w, 14, stroke=0, fill=1)
    c.rect(0, 0, w, 14, stroke=0, fill=1)
    c.setStrokeColor(GOLD)
    c.setLineWidth(2.5)
    c.roundRect(28, 28, w - 56, h - 56, 14)
    c.setStrokeColor(EMERALD)
    c.setLineWidth(0.8)
    c.roundRect(38, 38, w - 76, h - 76, 10)

    # header
    logo_drawn = False
    if logo:
        try:
            logo_img = ImageReader(io.BytesIO(logo))
            lw, lh = logo_img.getSize()
            scale = min(110 / lw, 52 / lh)
            dw, dh = lw * scale, lh * scale
            c.drawImage(logo_img, w / 2 - dw / 2, h - 64 - dh, dw, dh, mask="auto")
            logo_drawn = True
        except Exception:
            logo_drawn = False
    if not logo_drawn:
        c.setFillColor(EMERALD)
        c.circle(w / 2, h - 90, 26, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont("Helvetica-Bold", 15)
        c.drawCentredString(w / 2, h - 95, "THI")

    header_text = (settings.get("cert_header_text") or "YAYASAN PENDIDIKAN ISLAM TUNAS HARAPAN ILAHI · THI LEARNING ECOSYSTEM").strip()
    c.setFillColor(MUTED)
    c.setFont("Helvetica", _fit(c, header_text, "Helvetica", 10, w - 120))
    c.drawCentredString(w / 2, h - 130, header_text)

    title_text = (
        (settings.get("cert_title_offline") or "SERTIFIKAT PELATIHAN")
        if is_offline
        else (settings.get("cert_title_online") or "SERTIFIKAT KELULUSAN")
    ).strip()
    c.setFillColor(GOLD)
    c.setFont("Helvetica-Bold", _fit(c, title_text, "Helvetica-Bold", 28, w - 140))
    c.drawCentredString(w / 2, h - 168, title_text)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 11)
    c.drawCentredString(w / 2, h - 189, f"Nomor: {cert['serial']}")

    # recipient
    intro_text = (settings.get("cert_intro_text") or "Diberikan kepada").strip()
    c.setFont("Helvetica", 12)
    c.drawCentredString(w / 2, h - 224, intro_text)
    c.setFillColor(INK)
    size = _fit(c, cert["user_name"], "Helvetica-Bold", 29, w - 200)
    c.setFont("Helvetica-Bold", size)
    c.drawCentredString(w / 2, h - 258, cert["user_name"])
    c.setStrokeColor(GOLD)
    c.setLineWidth(1)
    c.line(w / 2 - 190, h - 270, w / 2 + 190, h - 270)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 10.5)
    c.drawCentredString(w / 2, h - 286, f"NIP {cert['employee_id']}  ·  Unit {cert['unit']}")

    if is_offline:
        body_offline = (settings.get("cert_body_offline") or "sebagai peserta yang telah mengikuti pelatihan tatap muka (offline)").strip()
        c.setFont("Helvetica", _fit(c, body_offline, "Helvetica", 12, w - 160))
        c.drawCentredString(w / 2, h - 316, body_offline)
        c.setFillColor(EMERALD)
        size = _fit(c, cert["course_title"], "Helvetica-Bold", 19, w - 200)
        c.setFont("Helvetica-Bold", size)
        c.drawCentredString(w / 2, h - 342, cert["course_title"])
        c.setFillColor(MUTED)
        details = []
        if cert.get("training_date"):
            details.append(f"Waktu: {cert['training_date']}")
        if cert.get("duration_hours") is not None:
            details.append(f"Beban: {_fmt_hours(cert['duration_hours'])} JP")
        if cert.get("instructor"):
            details.append(f"Pemateri: {cert['instructor']}")
        detail_line = "  ·  ".join(details)
        d_size = _fit(c, detail_line, "Helvetica", 10.5, w - 160)
        c.setFont("Helvetica", d_size)
        c.drawCentredString(w / 2, h - 368, detail_line)
    else:
        body_online = (settings.get("cert_body_online") or "atas keberhasilan menyelesaikan seluruh materi, tugas, dan tes kelulusan kursus").strip()
        c.setFont("Helvetica", _fit(c, body_online, "Helvetica", 12, w - 160))
        c.drawCentredString(w / 2, h - 318, body_online)
        c.setFillColor(EMERALD)
        size = _fit(c, cert["course_title"], "Helvetica-Bold", 19, w - 220)
        c.setFont("Helvetica-Bold", size)
        c.drawCentredString(w / 2, h - 346, cert["course_title"])
        c.setFillColor(MUTED)
        c.setFont("Helvetica", 11)
        c.drawCentredString(w / 2, h - 370, f"dengan nilai tes kelulusan {cert.get('score') or 0}")

    # QR (left)
    qr = QrCodeWidget(verify_url, barLevel="M")
    x0, y0, x1, y1 = qr.getBounds()
    qsize = 86
    d = Drawing(qsize, qsize, transform=[qsize / (x1 - x0), 0, 0, qsize / (y1 - y0), 0, 0])
    d.add(qr)
    renderPDF.draw(d, c, 72, 66)
    c.setFont("Helvetica", 7.5)
    footer_note = (settings.get("cert_footer_note") or "Pindai untuk verifikasi keaslian").strip()
    c.drawString(72, 56, footer_note)

    # date (center)
    c.setFillColor(INK)
    c.setFont("Helvetica", 10.5)
    c.drawCentredString(w / 2, 96, f"Diterbitkan {_id_date(cert['issued_at'])}")

    # signature (right)
    sx = w - 230
    c.setFont("Helvetica", 10)
    c.setFillColor(MUTED)
    signer_label = (settings.get("cert_signer_label") or "Mengetahui,").strip()
    c.drawCentredString(sx, 160, signer_label)
    if signature:
        try:
            img = ImageReader(io.BytesIO(signature))
            iw, ih = img.getSize()
            scale = min(150 / iw, 54 / ih)
            c.drawImage(img, sx - iw * scale / 2, 100, iw * scale, ih * scale, mask="auto")
        except Exception:
            pass
    c.setStrokeColor(INK)
    c.setLineWidth(0.6)
    c.line(sx - 95, 94, sx + 95, 94)
    c.setFillColor(INK)
    name = settings.get("signer_name") or ""
    c.setFont("Helvetica-Bold", _fit(c, name, "Helvetica-Bold", 11.5, 230))
    c.drawCentredString(sx, 80, name)
    c.setFillColor(MUTED)
    title = settings.get("signer_title") or ""
    c.setFont("Helvetica", _fit(c, title, "Helvetica", 9.5, 250))
    c.drawCentredString(sx, 67, title)

    c.showPage()
    c.save()
    return buf.getvalue()
