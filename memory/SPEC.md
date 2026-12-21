# LMS THI — The THI Learning Excellence System (YPI Tunas Harapan Ilahi)
Internal teacher LMS. Indonesian UI, glassmorphism, emerald #005929 + gold #d97706, Light Glass / Soft Dark toggle (localStorage `lms-thi-theme`, class `dark` on <html>).

## Auth (backend/services/hrms_sso.py, routers/auth.py, lib/auth.py)
- GET /api/auth/hrms/login → creates one-time `state` (db.oauth_states + HttpOnly cookie `hrms_oauth_state`) → redirects to HRMS authorize (or /mock-hrms in mock mode).
- GET /api/auth/hrms/callback?code&state → state must match cookie AND DB (anti-CSRF) → code exchanged for id_token JWT (HS256, HRMS_JWT_SECRET, iss hrms.thi.web.id, aud HRMS_CLIENT_ID) → JIT provision/sync user (unit, position, role, is_active) → inactive rejected → session cookie `lms_session` (HttpOnly, Secure, Lax, 8h; sha256 hash in db.sessions).
- POST /api/auth/logout, GET /api/auth/me, GET /api/auth/config. Mock: GET /api/auth/hrms/mock/directory, POST /api/auth/hrms/mock/authorize.
- Google admin backup login: Emergent-managed Google → /auth/google#session_id → POST /api/auth/google/session → admitted only if Google email == email of an active LMS admin (users.role=admin, lowercase) → same lms_session cookie.
- .env placeholders: HRMS_MOCK_MODE, HRMS_SSO_URL, HRMS_CLIENT_ID, HRMS_CLIENT_SECRET, HRMS_JWT_SECRET, HRMS_CALLBACK_URL, GOOGLE_OAUTH_CLIENT_ID/SECRET, GOOGLE_DRIVE_REFRESH_TOKEN, GOOGLE_DRIVE_FOLDER_ID (optional). IT guide: /app/docs/INTEGRASI_IT.md.

## Roles
- guru: sees active courses containing own unit; modules, video embed (YouTube/Drive/Vimeo), mark complete, quiz (MCQ auto + essay AI feedback via Claude/Emergent key), assignment upload, final test, certificates.
- admin: analytics all units (filter + search), course builder (modules, video, assignment, quiz, final questions, passing grade, attempts, timer), review queue (grade + feedback, status Perlu Revisi/Selesai).

## Data (Mongo)
users, hrms_directory (mock HRMS source), sessions, oauth_states, mock_codes, courses (modules + quiz + final_questions embedded), module_progress, submissions (file meta: storage google_drive|app_storage, drive link, status, grade, feedback), quiz_attempts, final_attempts (started/expires/submitted, score), certificates, activities.

## Rules
- Assignment files: Google Drive (school's Google One account via OAuth refresh token — service accounts can't write to personal Drive) when GOOGLE_OAUTH_CLIENT_ID/SECRET + GOOGLE_DRIVE_REFRESH_TOKEN set; folder = GOOGLE_DRIVE_FOLDER_ID or auto-created 'LMS THI - Tugas Guru' (id cached in db.settings). Otherwise / on Drive error → Emergent object storage (download /api/submissions/{id}/file).
- Admin /admin/integrations: GET /api/admin/integrations (which keys are set, never values), POST /api/admin/integrations/drive/check.
- Certificates carry a QR → public /verify/:serial (GET /api/certificates/verify/{serial}, no login, public fields only).
- Final test: requires all materials done; max_attempts; timer server-enforced (90s grace); MCQ auto graded.
- Lulus + certificate auto-issued (services/progress.ensure_certificate) when all modules complete, all assignments status selesai, best final ≥ passing_grade.

## Certificate PDF & reminders
- GET /api/certificates/{serial}/pdf (owner or admin) → reportlab A4 landscape: name, NIP, unit, course, score, date, QR → {public origin}/verify/{serial}, signer name/title + signature image from db.settings{key:"certificate"} (admin page /admin/settings: GET/PUT /api/admin/settings/certificate, POST/GET /api/admin/settings/signature, image in object storage).
- Deadline reminders: .emergent/crons.yml daily 07:00 Asia/Jakarta → POST /api/cron/deadline-reminders (Bearer WEBHOOK_CRON_SECRET, idempotent per X-Webhook-Id in db.cron_runs) → background services/reminders.run_reminders: per active guru, assignments due today+3 not submitted / perlu_revisi + course deadline today+3 not graduated → one digest email; db.reminder_log prevents duplicates per user+due date; db.reminder_runs summary. Admin preview/run-now: GET /api/admin/reminders/preview, POST /api/admin/reminders/run.
- emailer.py: Gmail SMTP when SMTP_APP_PASSWORD set (defaults smtp.gmail.com:587, ypitunasharapanilahi@gmail.com), else Emergent managed email (reply-to ypitunasharapanilahi@gmail.com, paced 61s/send, stops on billing pause). email_guard._assert_safe_email on every send.
