# Panduan Instalasi LMS THI di Ubuntu Server (Docker + GitHub + Cloudflare Tunnel)

Target domain produksi: **`https://belajar.thi.web.id`**

---

## Prasyarat di Server Ubuntu
- Ubuntu Server 22.04 / 24.04
- **Docker Engine** + **Docker Compose plugin** (`docker compose version`)
- **Git** (`sudo apt-get update && sudo apt-get install -y git`)
- Domain `thi.web.id` sudah aktif di **Cloudflare DNS**

---

## Langkah 1 — Pull Source Code dari GitHub
```bash
sudo mkdir -p /opt/lms-thi
sudo chown -R $USER:$USER /opt/lms-thi
git clone https://github.com/baksoholic/lms-thi-pro.git /opt/lms-thi
cd /opt/lms-thi
```
*(Jika repo diset Private, gunakan SSH deploy key atau Personal Access Token GitHub.)*

---

## Langkah 2 — Konfigurasi `.env`
```bash
cp .env.docker.example .env
```
Generate dua random secret dulu:
```bash
openssl rand -hex 32
openssl rand -hex 32
```
Lalu edit `.env`:
```bash
nano .env
```
Pastikan nilai berikut terisi benar:
```env
APP_PORT=8080
PUBLIC_BASE_URL=https://belajar.thi.web.id
CORS_ORIGINS=https://belajar.thi.web.id
COOKIE_SECURE=true
SESSION_TTL_HOURS=8

DB_NAME=lms_thi

SUPERADMIN_EMAIL=ypitunasharapanilahi@gmail.com
SUPERADMIN_PASSWORD=GANTI_PASSWORD_SUPERADMIN
SUPERADMIN_NAME=Super Admin LMS THI
SUPERADMIN_RESET_PASSWORD=false

HRMS_JWT_SECRET=<hasil_openssl_rand_1>
WEBHOOK_CRON_SECRET=<hasil_openssl_rand_2>

HRMS_SSO_URL=https://hrms.thi.web.id
HRMS_CLIENT_ID=lms-thi-prod
HRMS_CLIENT_SECRET=
HRMS_CALLBACK_URL=https://belajar.thi.web.id/api/auth/hrms/callback

CLOUDFLARE_TUNNEL_TOKEN=
```

---

## Langkah 3 — Build & Jalankan Docker Compose (MongoDB + Backend + Frontend)
```bash
docker compose up -d --build
docker compose ps
```
Verifikasi dari terminal server:
```bash
curl -s http://127.0.0.1:8080/api/
# Harus membalas: {"message":"LMS THI API"}
```

*(Opsional, hanya jika ingin mengisi 4 kursus contoh & user dummy awal — jalankan sekali saja):*
```bash
docker compose exec backend python seed.py
```

---

## Langkah 4 — Setting Cloudflare Tunnel (`belajar.thi.web.id`)

### Cara A — Menggunakan Container `cloudflared` di `docker-compose.yml` (Direkomendasikan)
1. Buka **Cloudflare Zero Trust Dashboard** (`https://one.dash.cloudflare.com`) → pilih akun Anda.
2. Masuk ke **Networks** → **Tunnels** → klik **Create a tunnel**.
3. Pilih **Cloudflared** → beri nama misal `lms-thi-ubuntu` → **Save tunnel**.
4. Salin **Token** dari perintah instalasi yang muncul (string panjang `eyJhIjoi...`).
5. Tempel token tersebut ke file `.env` di server Ubuntu:
   ```env
   CLOUDFLARE_TUNNEL_TOKEN=eyJhIjoi...
   ```
6. Kembali ke dashboard Cloudflare Tunnel → tab **Public Hostname** → klik **Add a public hostname**:
   - **Subdomain**: `belajar`
   - **Domain**: `thi.web.id`
   - **Service Type**: `HTTP`
   - **URL**: **`frontend:80`** *(karena berada di jaringan Docker yang sama)*
   - Simpan (**Save hostname**). Cloudflare otomatis membuat DNS CNAME record untuk `belajar.thi.web.id`.
7. Jalankan container `cloudflared` di server Ubuntu:
   ```bash
   cd /opt/lms-thi
   docker compose --profile tunnel up -d
   docker compose logs -f cloudflared
   ```
   Pastikan muncul log `Registered tunnel connection`.

### Cara B — Jika `cloudflared` Sudah Terinstall Langsung di Host Ubuntu
Pada langkah **Public Hostname** di Cloudflare Zero Trust:
- **Subdomain**: `belajar` | **Domain**: `thi.web.id`
- **Service Type**: `HTTP` | **URL**: **`127.0.0.1:8080`**

*(Atau bila pakai config lokal `/etc/cloudflared/config.yml`:)*
```yaml
ingress:
  - hostname: belajar.thi.web.id
    service: http://127.0.0.1:8080
  - service: http_status:404
```
Lalu `sudo systemctl restart cloudflared`.

---

## Langkah 5 — Verifikasi & Setup Awal di Browser
1. Buka **`https://belajar.thi.web.id/login`**.
2. Login menggunakan form Email & Kata Sandi Super Admin (`ypitunasharapanilahi@gmail.com`).
3. Buka menu **Integrasi** (`/admin/integrations`, hanya muncul untuk Super Admin):
   - Masukkan `HRMS_CLIENT_ID`, `HRMS_CLIENT_SECRET`, dan `HRMS_JWT_SECRET` dari tim HRMS.
   - Opsional: isi kredensial Google Drive & Gmail App Password.
4. Buka menu **Kelola Pengguna** (`/admin/users`) untuk mengatur peran user (`Guru`, `Admin / Fasilitator`, atau `Super Admin`).
5. Buka menu **Pengaturan** (`/admin/settings`) untuk mengisi nama, jabatan, dan scan tanda tangan sertifikat PDF.

---

## Update Aplikasi dari GitHub (Saat Ada Perubahan Baru)
```bash
cd /opt/lms-thi
git pull origin main
docker compose --profile tunnel up -d --build
```
*(Gunakan `docker compose up -d --build` jika memakai Cara B.)*

## Cron Pengingat Tenggat H-3 (Opsional)
Tambahkan di `crontab -e` pada server Ubuntu (07.00 WIB = 00.00 UTC):
```cron
0 0 * * * curl -sf -X POST http://127.0.0.1:8080/api/cron/deadline-reminders -H "Authorization: Bearer <WEBHOOK_CRON_SECRET>" > /dev/null 2>&1
```
