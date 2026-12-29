# Panduan Menjalankan LMS THI Secara Lokal (Windows)

## Prasyarat
- **Node.js** 20+ & **npm**
- **Python 3.12**
- **MongoDB** lokal (`mongodb://localhost:27017`) atau MongoDB Atlas

## Langkah Menjalankan Aplikasi

### Terminal 1 — Backend (FastAPI, port `8001`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt

# Salin env jika belum ada
copy .env.example .env

# Isi data demo (11 pegawai HRMS, 4 kursus, akun Super Admin, sertifikat contoh)
.\.venv\Scripts\python.exe seed.py

# Jalankan server API
.\.venv\Scripts\uvicorn.exe server:app --host 127.0.0.1 --port 8001 --reload
```

### Terminal 2 — Frontend (Vite + React, port `3000`)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Buka **`http://localhost:3000`**.

## Login
- **Super Admin**: Gunakan form email & kata sandi di `/login` (dikonfigurasi lewat `SUPERADMIN_EMAIL` dan `SUPERADMIN_PASSWORD` di `backend/.env`).
- **Pegawai / Guru (HRMS SSO)**: Klik **Masuk dengan Akun HRMS THI** setelah kredensial SSO diisi di `backend/.env` atau menu **Integrasi** (`/admin/integrations`), atau gunakan akun demo hasil `seed.py` dengan menyetel kata sandi pengguna dari akun Super Admin / halaman Keamanan Akun.

Untuk deploy produksi di Ubuntu Server dengan Docker & Cloudflare Tunnel, lihat [docs/DEPLOY_UBUNTU_DOCKER.md](docs/DEPLOY_UBUNTU_DOCKER.md).
