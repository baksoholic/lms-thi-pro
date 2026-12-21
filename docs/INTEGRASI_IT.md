# Panduan Integrasi untuk Tim IT — LMS THI

Semua nilai rahasia diisi lewat kartu Secrets di Emergent (bukan di kode / Git). Status kesiapan bisa dilihat admin di menu **Integrasi** (`/admin/integrations`).

## 1. SSO HRMS THI (hrms.thi.web.id)

LMS memakai alur **OAuth 2.0 Authorization Code** dengan `state` anti-CSRF (cookie HttpOnly + catatan sekali pakai di database).

| Variabel | Isi |
|---|---|
| `HRMS_SSO_URL` | `https://hrms.thi.web.id` |
| `HRMS_CLIENT_ID` | client ID aplikasi LMS di HRMS |
| `HRMS_CLIENT_SECRET` | client secret aplikasi LMS |
| `HRMS_JWT_SECRET` | kunci HS256 untuk menandatangani `id_token` |
| `HRMS_CALLBACK_URL` | `https://<domain-lms>/api/auth/hrms/callback` (daftarkan sebagai redirect URI di HRMS) |
| `HRMS_MOCK_MODE` | `false` untuk memakai HRMS asli (default `true` = simulasi) |

Kontrak yang diharapkan dari HRMS:

1. **Authorize**: `GET {HRMS_SSO_URL}/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&scope=openid profile employee&state=…` → setelah login, HRMS redirect ke `HRMS_CALLBACK_URL?code=…&state=…`.
2. **Token**: `POST {HRMS_SSO_URL}/oauth/token` (form: `grant_type=authorization_code, code, redirect_uri, client_id, client_secret`) → JSON `{"id_token": "<JWT>"}`.
3. **id_token** (JWT HS256, `iss = hrms.thi.web.id`, `aud = HRMS_CLIENT_ID`, `exp` wajib) berisi klaim:
   `employee_id`, `full_name`, `email`, `unit` (TKIT/SDIT/SMPIT/SMAIT), `position`, `role` (`guru`/`admin`), `is_active` (boolean).

Perilaku LMS: pegawai baru dibuat otomatis, pegawai lama disinkronkan (nama, email, unit, jabatan, peran, status). `is_active: false` → akses ditolak. Jika endpoint atau algoritma HRMS berbeda (misal RS256/JWKS), cukup ubah `backend/services/hrms_sso.py` (`authorize_url`, `exchange_code`, `verify_id_token`).

## 2. Google Drive (akun Google One sekolah)

Service account **tidak bisa** dipakai untuk Drive pribadi/Google One (tidak punya kuota penyimpanan). LMS mengunggah sebagai akun sekolah memakai OAuth + refresh token.

| Variabel | Isi |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | OAuth client (tipe *Web application*) dari Google Cloud |
| `GOOGLE_OAUTH_CLIENT_SECRET` | secret client tersebut |
| `GOOGLE_DRIVE_REFRESH_TOKEN` | refresh token akun Google sekolah |
| `GOOGLE_DRIVE_FOLDER_ID` | opsional — kosongkan agar LMS membuat folder "LMS THI - Tugas Guru" sendiri |

Langkah:
1. Google Cloud Console → buat project → aktifkan **Google Drive API**.
2. OAuth consent screen: tipe External, tambahkan akun sekolah sebagai test user, lalu **Publish to production** (status *Testing* membuat refresh token kedaluwarsa setiap 7 hari).
3. Credentials → OAuth client ID → *Web application* → tambahkan Authorized redirect URI `https://developers.google.com/oauthplayground`.
4. Buka https://developers.google.com/oauthplayground → ikon gear → centang *Use your own OAuth credentials* → isi client ID & secret.
5. Scope: `https://www.googleapis.com/auth/drive.file` (disarankan; gunakan `…/auth/drive` hanya jika ingin memakai folder yang sudah ada).
6. Authorize dengan akun sekolah → *Exchange authorization code for tokens* → salin **Refresh token**.
7. Isi keempat nilai di kartu Secrets, lalu klik **Uji koneksi Drive** di menu Integrasi.

Jika muncul `invalid_grant`, refresh token sudah dicabut/kedaluwarsa — ulangi langkah 4–6.

## 3. Login Google cadangan (admin)

Sudah aktif tanpa konfigurasi. Hanya email Google yang **sama persis** dengan email admin aktif di LMS (tersinkron dari HRMS) yang bisa masuk.

## 4. Email pengingat via SMTP Gmail (ypitunasharapanilahi@gmail.com)

Pengingat tenggat H-3 dikirim setiap hari pukul 07.00 WIB (`.emergent/crons.yml` → `POST /api/cron/deadline-reminders`, dilindungi `WEBHOOK_CRON_SECRET`). Satu email ringkasan per guru; tidak dikirim ulang untuk tenggat yang sama.

| Variabel | Isi |
|---|---|
| `SMTP_APP_PASSWORD` | App Password 16 karakter dari akun Gmail sekolah (wajib) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_FROM_EMAIL` | opsional — default `smtp.gmail.com`, `587`, `ypitunasharapanilahi@gmail.com` |

Langkah: Google Account → Security → aktifkan **2-Step Verification** → buka https://myaccount.google.com/apppasswords → buat App Password "LMS THI" → isi di kartu Secrets. Jangan pakai kata sandi Gmail biasa. Batas Gmail pribadi ±500 email/24 jam. Error `535` = App Password salah/dicabut (App Password otomatis dicabut bila kata sandi Gmail diganti).
Selama App Password belum diisi, email dikirim lewat layanan email Emergent (pengirim hey@emergentagent.com, balasan ke email sekolah) — membutuhkan saldo kredit Emergent.

## 5. Sertifikat PDF

Admin → **Pengaturan**: isi nama & jabatan penanda tangan, unggah scan tanda tangan (PNG transparan). PDF A4 landscape memuat kode QR ke halaman verifikasi publik `/verify/<nomor>`.
