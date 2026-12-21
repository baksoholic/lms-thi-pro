# LMS THI — The THI Learning Excellence System (YPI Tunas Harapan Ilahi)
Internal teacher LMS. Indonesian UI, glassmorphism, emerald `#005929` + gold `#d97706`, Light Glass / Soft Dark toggle (localStorage `lms-thi-theme`, class `dark` on `<html>`).

## Auth (`backend/services/hrms_sso.py`, `routers/auth.py`, `lib/auth.py`, `lib/bootstrap.py`)
- `GET /api/auth/hrms/login` → one-time `state` → HRMS authorize (`HRMS_SSO_URL/oauth/authorize`).
- `GET /api/auth/hrms/callback?code&state` → anti-CSRF state check → HS256 JWT `id_token` → JIT sync user (`role`: `guru` | `admin` | `superadmin`) → session cookie `lms_session`.
- `POST /api/auth/login` → email + bcrypt password login (Super Admin default configured via `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD`).
- `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/config`.

## Roles
- `guru`: active courses for own unit, modules, video embed, mark complete, quiz (typing-only essays), assignments (typing-only note + file upload), final test, online & offline certificates.
- `admin`: analytics all units, course builder, review queue, offline trainings & auto PDF certificates (`/admin/offline-trainings`), certificate signer & reminders (`/admin/settings`). Cannot access Integrations or User Role Management.
- `superadmin`: all `admin` features + dynamic integrations (`/admin/integrations`) + user role management (`/admin/users`).

## Data (Mongo)
`users`, `hrms_directory`, `sessions`, `oauth_states`, `mock_codes`, `courses`, `module_progress`, `submissions`, `quiz_attempts`, `final_attempts`, `certificates` (`source`: `online` | `offline`), `offline_trainings`, `settings`, `activities`, `reminder_log`, `reminder_runs`, `cron_runs`.

## Offline Training Certificates
- `GET /api/admin/offline-trainings/users`, `GET /api/admin/offline-trainings`, `POST /api/admin/offline-trainings`, `DELETE /api/admin/offline-trainings/{id}`.
- Auto-generates serial `THI-OFF-YYYY-XXXXXX` and QR code pointing to `{PUBLIC_BASE_URL}/verify/{serial}`.
- `GET /api/certificates/{serial}/pdf` renders both online graduation and offline training certificates.
