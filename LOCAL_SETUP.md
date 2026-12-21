# Panduan Menjalankan LMS THI Secara Lokal (Windows)

Project ini sudah disesuaikan agar tidak bergantung pada platform **emergent.sh** saat dijalankan di komputer lokal:

- **Object Storage** ([backend/storage.py](backend/storage.py)): Otomatis memakai penyimpanan lokal (`backend/uploads/`) ketika `STORAGE_BACKEND=local` atau `EMERGENT_STORAGE_KEY` kosong.
- **AI Essay Feedback** ([backend/services/ai_feedback.py](backend/services/ai_feedback.py)): Tidak lagi gagal import saat `emergentintegrations` tidak terinstall; fitur kuis tetap jalan normal (feedback esai AI otomatis dilewati).
- **Cookie & URL Publik** ([backend/lib/auth.py](backend/lib/auth.py), [backend/routers/auth.py](backend/routers/auth.py), [backend/routers/settings.py](backend/routers/settings.py)): Flag `secure` pada cookie diatur lewat `COOKIE_SECURE=false` untuk HTTP lokal, dan base URL QR/email diatur lewat `PUBLIC_BASE_URL=http://localhost:3000`.
- **Login Google Cadangan Emergent**: Dinonaktifkan secara default di lokal (`GOOGLE_ADMIN_LOGIN_ENABLED=false`). Gunakan **Mode Simulasi SSO HRMS** (`/mock-hrms`).
- **Frontend Plugins**: Paket `@emergentbase/overlay` dan `@emergentbase/visual-edits` sudah dihapus dari [frontend/package.json](frontend/package.json) dan [frontend/vite.config.ts](frontend/vite.config.ts).

> **Catatan Penting soal Lokasi Folder:** Folder saat ini berada di `G:\Other computers\...` (Google Drive). Sangat disarankan menyalin folder `LMS-THI` ke disk lokal (misalnya `C:\Projects\LMS-THI`) sebelum menjalankan `npm install` dan membuat Python `.venv`, agar instalasi cepat dan tidak terkunci sinkronisasi Google Drive.

---

## Prasyarat yang Belum Terdeteksi di Komputer Ini

Saat pengecekan dilakukan:
- ✅ **Node.js** `v24.19.0` & **npm** `11.17.0` (sudah terinstall)
- ❌ **Python** belum terinstall (disarankan **Python 3.12**)
- ❌ **MongoDB** belum terinstall (bisa pakai MongoDB Community lokal atau **MongoDB Atlas** gratis)

### 1. Install Python 3.12
```powershell
winget install Python.Python.3.12
```
Setelah selesai, buka terminal baru dan cek `python --version`.

### 2. Siapkan MongoDB
Pilih salah satu:
- **Opsi A — MongoDB Lokal:**
  ```powershell
  winget install MongoDB.Server
  ```
  Pastikan service MongoDB berjalan di `mongodb://localhost:27017` (sudah cocok dengan `backend/.env`).
- **Opsi B — MongoDB Atlas (tanpa install lokal):**
  Buat cluster gratis di https://www.mongodb.com/atlas, lalu ganti `MONGO_URL` di `backend/.env` dengan connection string Atlas Anda.

---

## Langkah Menjalankan Aplikasi

### Terminal 1 — Backend (FastAPI, port `8001`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Isi data demo (11 pegawai HRMS, 4 kursus, progress, tugas, sertifikat contoh)
python seed.py

# Jalankan server API
uvicorn server:app --host 127.0.0.1 --port 8001 --reload
```
Cek backend di browser: `http://localhost:8001/api/` (harus mengembalikan `{"message":"LMS THI API"}`).

> Jika `PowerShell` menolak menjalankan `.ps1`, jalankan sekali:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
> atau gunakan `npm.cmd` / `.\.venv\Scripts\activate.bat`.

### Terminal 2 — Frontend (Vite + React, port `3000`)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
*(Jika folder masih berada di Google Drive `G:\`, jalankan dengan `$env:VITE_USE_POLLING="true"; npm.cmd run dev` agar perubahan file terdeteksi.)*

Buka di browser: **`http://localhost:3000`**

---

## Cara Login di Mode Lokal
1. Di halaman login, klik **Masuk dengan Akun HRMS THI**.
2. Karena `HRMS_MOCK_MODE=true`, Anda akan diarahkan ke halaman simulasi `/mock-hrms`.
3. Pilih salah satu akun pegawai contoh (misalnya Admin `Ustadzah Siti Rahmawati` atau Guru `Ustadz Muhammad Rizki Pratama`).

---

## Catatan Opsional
- **Verifikasi email pengingat (`email_guard.py`)**: Untuk mengirim email pengingat lewat Gmail SMTP (`SMTP_APP_PASSWORD`), link di dalam email wajib memakai `https://`. Saat testing lokal dengan `http://localhost:3000`, `email_guard.py` akan menolak URL non-HTTPS sesuai desain keamanannya.
- **Upload tugas ke Google Drive**: Kosongkan `GOOGLE_*` di `backend/.env` agar otomatis tersimpan di `backend/uploads/`. Isi jika ingin menguji integrasi Google Drive.
