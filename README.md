# LMS THI — The THI Learning Excellence System

Internal teacher Learning Management System for **YPI Tunas Harapan Ilahi** (TKIT, SDIT, SMPIT, SMAIT).

## Stack
- **Backend**: FastAPI + Motor (async MongoDB) + Pydantic v2 + ReportLab PDF (`backend/`)
- **Frontend**: Vite + React 19 + TypeScript strict + Tailwind v4 (`frontend/`)
- **Database**: MongoDB 7+

## Main Features
- **Authentication**: HRMS THI OAuth 2.0 SSO (with mock mode for testing) + **Super Admin** email/password login (`bcrypt` hashed).
- **Roles**: `guru` & `superadmin`.
- **Online Learning**: Course builder, modules with video embeds, typing-only essay quiz/assignments, timed server-enforced final exam, review queue, and auto-issued PDF graduation certificates with QR verification (`/verify/:serial`).
- **Offline Training & Certificates**: Super Admin module (`/admin/offline-trainings`) to input offline training (title, date, instructor, JP hours), pick participants, and auto-generate PDF certificates with unique serial numbers and QR codes.
- **Dynamic Integrations**: Configure HRMS SSO, Google Drive OAuth, and Gmail SMTP directly in the Super Admin UI (`/admin/integrations`).

## Quick Start
- **Local (Windows)**: See [LOCAL_SETUP.md](LOCAL_SETUP.md).
- **Production (Ubuntu Server + Docker + Cloudflare Tunnel)**: See [docs/DEPLOY_UBUNTU_DOCKER.md](docs/DEPLOY_UBUNTU_DOCKER.md).
- **IT Integration Contract**: See [docs/INTEGRASI_IT.md](docs/INTEGRASI_IT.md).
