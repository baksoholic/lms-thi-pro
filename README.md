# LMS THI — The THI Learning Excellence System

Internal teacher Learning Management System for **YPI Tunas Harapan Ilahi** (TKIT, SDIT, SMPIT, SMAIT).

## Stack
- **Backend**: FastAPI + Motor (async MongoDB) + Pydantic v2 + ReportLab PDF (`backend/`)
- **Frontend**: Vite + React 19 + TypeScript strict + Tailwind v4 (`frontend/`)
- **Database**: MongoDB 7+

## Main Features
- **Authentication**: HRMS THI OAuth 2.0 SSO + Google OAuth sign-in/account linking + email/password login (`bcrypt` hashed).
- **Roles**: `guru` (Peserta), `fasilitator` (kelola & nilai kursus buatannya), `viewer` (Pengurus Yayasan, read-only analitik), `admin` (kelola seluruh kursus, review, pelatihan offline & sertifikat), and `superadmin` (manajemen user, master unit, log aktivitas, backup/restore DB & integrasi).
- **Online Learning**: Course builder with unit & position targeting, modules with video embeds & downloadable materials, typing-only essay quiz/assignments, timed server-enforced final exam, review queue, and auto-issued PDF graduation certificates with QR verification (`/verify/:serial`).
- **Offline Training & Certificates**: Admin / Super Admin module (`/admin/offline-trainings`) to input offline training (title, date, instructor, JP hours), pick participants, and auto-generate PDF certificates with unique serial numbers, QR codes, and HRMS training sync.
- **Dynamic Integrations**: Configure HRMS SSO, Google Drive OAuth, and Gmail SMTP directly in the Super Admin UI (`/admin/integrations`).

## Quick Start
- **Local (Windows)**: See [LOCAL_SETUP.md](LOCAL_SETUP.md).
- **Production (Ubuntu Server + Docker + Cloudflare Tunnel)**: See [docs/DEPLOY_UBUNTU_DOCKER.md](docs/DEPLOY_UBUNTU_DOCKER.md).
- **IT Integration Contract**: See [docs/INTEGRASI_IT.md](docs/INTEGRASI_IT.md).
