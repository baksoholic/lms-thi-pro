# Panduan Deploy LMS THI di Ubuntu Server (Docker + GitHub + Cloudflare Tunnel)

## 1. Clone Project dari GitHub
```bash
sudo mkdir -p /opt/lms-thi
sudo chown -R $USER:$USER /opt/lms-thi
git clone https://github.com/baksoholic/lms-thi-pro.git /opt/lms-thi
cd /opt/lms-thi
```

*(Jika repositori **Private**, gunakan GitHub Personal Access Token atau Deploy Key SSH.)*

## 2. Siapkan File `.env`
```bash
cp .env.docker.example .env
nano .env
```
Isi minimal variabel berikut:
- `PUBLIC_BASE_URL` dan `CORS_ORIGINS`: domain publik Anda (misal `https://lms.thi.web.id`)
- `COOKIE_SECURE=true` (karena di balik HTTPS Cloudflare)
- `SUPERADMIN_EMAIL` dan `SUPERADMIN_PASSWORD` (kata sandi akun Super Admin)
- `HRMS_JWT_SECRET` dan `WEBHOOK_CRON_SECRET` — generate acak dengan:
  ```bash
  openssl rand -hex 32
  ```
- `CLOUDFLARE_TUNNEL_TOKEN` (jika memilih menjalankan `cloudflared` via Docker — lihat Langkah 4)

## 3. Build & Jalankan Stack (MongoDB + Backend + Frontend)
```bash
docker compose up -d --build
docker compose ps
```
Cek aplikasi secara lokal di server:
```bash
curl -s http://127.0.0.1:8080/api/
# Output: {"message":"LMS THI API"}
```

*(Opsional) Isi data demo awal (hanya sekali jika database masih kosong):*
```bash
docker compose exec backend python seed.py
```

## 4. Hubungkan Cloudflare Tunnel
Pilih salah satu opsi:

### Opsi A — Cloudflared di dalam Docker (Paling Praktis)
1. Buka **Cloudflare Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** (Cloudflared).
2. Beri nama tunnel (misal `lms-thi`), salin **Tunnel Token**.
3. Masukkan token ke `.env`:
   ```env
   CLOUDFLARE_TUNNEL_TOKEN=eyJhIjoi...
   ```
4. Pada tab **Public Hostname** di Cloudflare Zero Trust:
   - Subdomain / Domain: `lms.thi.web.id`
   - Service Type: `HTTP`
   - URL: **`frontend:80`**
5. Jalankan dengan profile `tunnel`:
   ```bash
   docker compose --profile tunnel up -d --build
   ```

### Opsi B — Cloudflared Sudah Terinstall di Host Ubuntu
Pada **Public Hostname** (Zero Trust) atau `/etc/cloudflared/config.yml`:
```yaml
ingress:
  - hostname: lms.thi.web.id
    service: http://127.0.0.1:8080
  - service: http_status:404
```
Lalu restart:
```bash
sudo systemctl restart cloudflared
```

## 5. Login Pertama & Konfigurasi Integrasi
1. Buka `https://lms.thi.web.id/login`.
2. Login menggunakan form **Super Admin** (`SUPERADMIN_EMAIL` & `SUPERADMIN_PASSWORD`).
3. Masuk ke menu **Integrasi** (`/admin/integrations`) untuk mengisi konfigurasi SSO HRMS, Google Drive, dan SMTP Gmail langsung dari UI.
4. Masuk ke menu **Pengaturan** (`/admin/settings`) untuk mengisi nama, jabatan, dan scan tanda tangan sertifikat PDF.

## 6. Update Aplikasi dari GitHub (Harian)
```bash
cd /opt/lms-thi
git pull origin main
docker compose up -d --build
```
*(Jika memakai profile tunnel: `docker compose --profile tunnel up -d --build`.)*

## 7. Cron Pengingat Tenggat H-3 (Opsional)
Tambahkan di `crontab -e` pada server Ubuntu (07.00 WIB = 00.00 UTC):
```cron
0 0 * * * curl -sf -X POST http://127.0.0.1:8080/api/cron/deadline-reminders -H "Authorization: Bearer <WEBHOOK_CRON_SECRET>" > /dev/null 2>&1
```

## 8. Backup Database & Upload
```bash
# Backup MongoDB
docker compose exec -T mongo mongodump --archive --gzip > backup-mongo-$(date +%F).gz

# Backup folder upload (tanda tangan & berkas tugas lokal)
docker run --rm -v lms-thi_uploads_data:/data -v $(pwd):/backup alpine tar czf /backup/backup-uploads-$(date +%F).tar.gz -C /data .
```
