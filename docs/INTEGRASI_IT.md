# Panduan Integrasi untuk Tim IT — LMS THI

Semua konfigurasi dapat diisi langsung oleh **Super Admin** melalui menu **Integrasi** (`/admin/integrations`) atau melalui variabel lingkungan (`.env`) di server. Nilai yang disimpan lewat UI tersimpan di MongoDB dan memiliki prioritas lebih tinggi daripada `.env`.

## 1. SSO HRMS THI (`hrms.thi.web.id`)

LMS memakai alur **OAuth 2.0 Authorization Code** dengan `state` anti-CSRF (cookie HttpOnly + catatan sekali pakai di database).

| Variabel | Isi |
|---|---|
| `HRMS_SSO_URL` | `https://hrms.thi.web.id` |
| `HRMS_CLIENT_ID` | client ID aplikasi LMS di HRMS |
| `HRMS_CLIENT_SECRET` | client secret aplikasi LMS |
| `HRMS_JWT_SECRET` | kunci HS256 untuk menandatangani `id_token` |
| `HRMS_CALLBACK_URL` | `https://<domain-lms>/api/auth/hrms/callback` (daftarkan sebagai redirect URI di HRMS) |
| `HRMS_TRAINING_SYNC_URL` | opsional — URL endpoint penerima riwayat pelatihan selesai (default `{HRMS_SSO_URL}/api/integrations/lms/trainings`) |
| `HRMS_SYNC_SECRET` | Bearer / `X-LMS-Secret` untuk otorisasi sinkronisasi sertifikat ke HRMS |

Kontrak dari HRMS:
1. **Authorize**: `GET {HRMS_SSO_URL}/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&scope=openid profile employee&state=…` → redirect ke `HRMS_CALLBACK_URL?code=…&state=…`.
2. **Token**: `POST {HRMS_SSO_URL}/oauth/token` → JSON `{"id_token": "<JWT>"}`.
3. **id_token** (JWT HS256, `iss = hrms.thi.web.id`, `aud = HRMS_CLIENT_ID`, `exp` wajib) berisi klaim:
   `employee_id`, `full_name`, `email`, `unit` (kode unit sesuai Master Unit, mis. `TKIT`/`SDIT`/`SMPIT`/`SMAIT`), `position`, `role` (`guru`/`fasilitator`/`viewer`/`admin`/`superadmin`), `is_active` (boolean). Peran hanya digunakan saat registrasi awal; login berikutnya tetap mempertahankan peran yang diatur di LMS.

## 2. Google Drive (akun Google One sekolah)

| Variabel | Isi |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | OAuth client (tipe *Web application*) dari Google Cloud |
| `GOOGLE_OAUTH_CLIENT_SECRET` | secret client tersebut |
| `GOOGLE_DRIVE_REFRESH_TOKEN` | refresh token akun Google sekolah |
| `GOOGLE_DRIVE_FOLDER_ID` | opsional — kosongkan agar LMS membuat folder `"LMS THI - Tugas Guru"` sendiri |

Langkah ringkas: aktifkan Google Drive API → Publish OAuth Consent Screen ke Production → buat OAuth Client ID (*Web application*, redirect URI `https://developers.google.com/oauthplayground`) → ambil refresh token dengan scope `https://www.googleapis.com/auth/drive.file` → simpan di menu **Integrasi** lalu klik **Uji koneksi Drive**.

## 3. Email Pengingat via SMTP Gmail

Pengingat tenggat H-3 dikirim lewat `POST /api/cron/deadline-reminders` (dilindungi `Authorization: Bearer <WEBHOOK_CRON_SECRET>`).

| Variabel | Isi |
|---|---|
| `SMTP_APP_PASSWORD` | App Password 16 karakter dari akun Gmail sekolah |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_FROM_EMAIL` / `EMAIL_REPLY_TO` | opsional — default `smtp.gmail.com`, `587`, `ypitunasharapanilahi@gmail.com` |

## 4. Sertifikat PDF (Online & Offline)

Super Admin → **Pengaturan**: isi nama & jabatan penanda tangan serta unggah scan tanda tangan (PNG transparan). PDF A4 landscape memuat kode QR ke halaman verifikasi publik `/verify/<nomor>`.
