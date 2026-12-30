// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type Unit = string;
export type Role = "guru" | "fasilitator" | "viewer" | "admin" | "superadmin";
export type SubmissionStatus = "menunggu_review" | "perlu_revisi" | "selesai";
export type GraduationStatus = "belum_mulai" | "berjalan" | "lulus";
export const UNITS: Unit[] = ["TKIT", "SDIT", "SMPIT", "SMAIT"];

export interface UnitIn {
  code: string;
  name: string;
  is_active: boolean;
  order: number;
}
export interface UnitItem extends UnitIn {
  id: string;
  user_count?: number;
  source?: string;
}

export interface User {
  id: string;
  employee_id: string;
  full_name: string;
  email: string;
  unit: Unit;
  position: string;
  role: Role;
  is_active: boolean;
  last_login_at: string | null;
  has_password?: boolean;
  google_email?: string | null;
  google_verified_at?: string | null;
}

export interface UserCreateIn {
  employee_id: string;
  full_name: string;
  email: string;
  unit: Unit;
  position: string;
  role: Role;
  password: string;
  is_active: boolean;
}

export interface UserUpdateIn {
  employee_id: string;
  full_name: string;
  email: string;
  unit: Unit;
  position: string;
}

export interface HrmsSyncOut {
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  message: string;
}

export interface HrmsEmployee {
  employee_id: string;
  full_name: string;
  email: string;
  unit: Unit;
  position: string;
  role: Role;
  is_active: boolean;
  provisioned: boolean;
}

export interface RedirectOut { redirect_url: string }
export interface AuthConfig { hrms_ready: boolean; hrms_url: string; password_login_enabled: boolean; google_login_enabled: boolean; drive_enabled: boolean }
export interface ConfigItem {
  name: string;
  is_set: boolean;
  source?: "db" | "env" | "none";
  is_secret?: boolean;
}
export interface IntegrationStatus {
  hrms_ready: boolean;
  hrms_items: ConfigItem[];
  hrms_callback_url: string;
  drive_configured: boolean;
  drive_items: ConfigItem[];
  admin_emails: string[];
  email_mode: "smtp" | "unconfigured";
  smtp_items: ConfigItem[];
  reply_to: string;
  values: Record<string, string>;
  updated_at: string | null;
}
export interface DriveCheck { ok: boolean; message: string; folder_link: string | null }
export interface CertificateSettingsIn {
  signer_name: string;
  signer_title: string;
  app_name?: string;
  app_subtitle?: string;
  institution_name?: string;
  cert_header_text?: string;
  cert_title_online?: string;
  cert_title_offline?: string;
  cert_intro_text?: string;
  cert_body_online?: string;
  cert_body_offline?: string;
  cert_signer_label?: string;
  cert_footer_note?: string;
}
export interface CertificateSettings extends CertificateSettingsIn {
  has_signature: boolean;
  has_logo: boolean;
  logo_url: string | null;
  updated_at: string | null;
}
export interface BrandingOut {
  app_name: string;
  app_subtitle: string;
  institution_name: string;
  has_logo: boolean;
  logo_url: string | null;
  updated_at: string | null;
}
export interface ReminderRecipient { full_name: string; email: string; unit: string; items: string[] }
export interface ReminderRun { run_id: string; due_date: string; sent: number; skipped: number; failed: number; note: string | null; at: string }
export interface ReminderPreview { due_date: string; email_mode: "smtp" | "unconfigured"; recipients: ReminderRecipient[]; last_run: ReminderRun | null }
export interface ReminderRunOut { accepted: boolean; run_id: string }
export interface ActivityLog {
  id: string;
  user_id: string;
  user_name: string;
  employee_id: string;
  unit: string;
  role: string;
  email: string;
  kind: string;
  text: string;
  at: string;
}
export interface ActivityLogsPage { items: ActivityLog[]; total: number }
export interface CollectionStat { name: string; count: number }
export interface DatabaseStats { db_name: string; total_documents: number; collections: CollectionStat[] }
export interface DatabaseRestoreOut {
  ok: boolean;
  collections_restored: number;
  documents_restored: number;
  backup_created_at: string | null;
}
export interface CertificateVerify {
  valid: boolean;
  serial: string;
  user_name: string;
  unit: string;
  course_title: string;
  score: number | null;
  issued_at: string;
  source?: "online" | "offline";
  training_date?: string | null;
  instructor?: string | null;
  duration_hours?: number | null;
}

export interface Question {
  id: string;
  type: "mcq" | "essay";
  prompt: string;
  options: string[];
  correct_index: number | null;
  explanation: string;
  model_answer: string;
}
export interface PublicQuestion { id: string; type: "mcq" | "essay"; prompt: string; options: string[] }
export interface Assignment { title: string; instructions: string; due_date: string | null }
export interface ModuleMaterial {
  id: string;
  filename: string;
  content_type: string;
  size: number;
  storage: "google_drive" | "app_storage";
  drive_file_id: string | null;
  drive_link: string | null;
  storage_path?: string | null;
}

export interface Module {
  id: string;
  title: string;
  description: string;
  video_url: string;
  content: string;
  duration_minutes: number;
  assignment: Assignment | null;
  materials?: ModuleMaterial[];
  quiz: Question[];
}
export interface CourseIn {
  title: string;
  description: string;
  category: string;
  units: Unit[];
  target_positions?: string[];
  thumbnail: string;
  passing_grade: number;
  max_attempts: number;
  final_duration_minutes: number;
  deadline: string | null;
  is_active: boolean;
  modules: Module[];
  final_questions: Question[];
}
export interface Course extends CourseIn {
  id: string;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export interface CourseSummary {
  id: string;
  title: string;
  description: string;
  category: string;
  units: Unit[];
  target_positions?: string[];
  thumbnail: string;
  deadline: string | null;
  is_active: boolean;
  module_count: number;
  completed_modules: number;
  progress: number;
  graduation_status: GraduationStatus;
  best_final_score: number | null;
  created_by?: string | null;
  created_by_name?: string | null;
}

export interface FileMeta {
  filename: string;
  content_type: string;
  size: number;
  storage: "google_drive" | "app_storage";
  drive_file_id: string | null;
  drive_link: string | null;
}
export interface Submission {
  id: string;
  user_id: string;
  user_name: string;
  user_unit: string;
  course_id: string;
  course_title: string;
  module_id: string;
  module_title: string;
  assignment_title: string;
  file: FileMeta;
  note: string;
  status: SubmissionStatus;
  grade: number | null;
  feedback: string;
  submitted_at: string;
  reviewed_at: string | null;
}
export interface ModuleView {
  id: string;
  title: string;
  description: string;
  video_url: string;
  content: string;
  duration_minutes: number;
  assignment: Assignment | null;
  materials?: ModuleMaterial[];
  quiz: PublicQuestion[];
  completed: boolean;
  submission: Submission | null;
  quiz_best: number | null;
  quiz_attempts: number;
}
export interface Certificate {
  id: string;
  serial: string;
  user_id: string;
  user_name: string;
  employee_id: string;
  unit: string;
  course_id: string;
  course_title: string;
  score: number | null;
  issued_at: string;
  source?: "online" | "offline";
  offline_training_id?: string | null;
  training_date?: string | null;
  instructor?: string | null;
  duration_hours?: number | null;
  hrms_sync_status?: "synced" | "failed" | "skipped" | null;
  hrms_synced_at?: string | null;
  hrms_sync_error?: string | null;
}
export interface OfflineTrainingIn {
  title: string;
  training_date: string;
  instructor: string;
  duration_hours: number;
  location: string;
  user_ids: string[];
}
export interface OfflineTrainingOut {
  id: string;
  title: string;
  training_date: string;
  instructor: string;
  duration_hours: number;
  location: string;
  created_by: string;
  created_at: string;
  certificates: Certificate[];
}
export interface Requirements { materials_done: boolean; assignments_done: boolean; final_passed: boolean }
export interface ActiveAttempt { id: string; expires_at: string }
export interface CourseDetail extends CourseSummary {
  passing_grade: number;
  max_attempts: number;
  final_duration_minutes: number;
  final_question_count: number;
  final_attempts_used: number;
  requirements: Requirements;
  modules: ModuleView[];
  certificate: Certificate | null;
  active_attempt: ActiveAttempt | null;
}

export interface QuestionResult {
  question_id: string;
  type: "mcq" | "essay";
  correct: boolean | null;
  score: number | null;
  feedback: string;
  correct_index: number | null;
  model_answer: string;
}
export interface QuizResult { score: number; attempts: number; results: QuestionResult[] }
export interface FinalStart {
  attempt_id: string;
  started_at: string;
  expires_at: string;
  duration_minutes: number;
  passing_grade: number;
  attempts_used: number;
  max_attempts: number;
  questions: PublicQuestion[];
}
export interface FinalResult {
  score: number;
  passed: boolean;
  correct_count: number;
  total: number;
  attempts_used: number;
  max_attempts: number;
  graduation_status: GraduationStatus;
  certificate: Certificate | null;
}

export interface Activity { id: string; kind: string; text: string; at: string }
export interface Deadline { course_id: string; course_title: string; label: string; due_date: string; kind: "assignment" | "course" }
export interface GuruKpis {
  active_courses: number;
  avg_progress: number;
  pending_reviews: number;
  avg_test_score: number | null;
  graduated_courses: number;
}
export interface GuruDashboard { today: string; kpis: GuruKpis; courses: CourseSummary[]; deadlines: Deadline[]; activities: Activity[] }
export interface AdminKpis {
  active_courses: number;
  total_teachers: number;
  avg_progress: number;
  pending_reviews: number;
  avg_test_score: number | null;
  graduated: number;
}
export interface UnitStat { unit: string; teachers: number; avg_progress: number; avg_score: number | null; graduated: number }
export interface TeacherRow {
  id: string;
  full_name: string;
  employee_id: string;
  unit: string;
  position: string;
  avg_progress: number;
  graduated: number;
  avg_score: number | null;
  last_login_at: string | null;
}
export interface AdminDashboard {
  today: string;
  kpis: AdminKpis;
  units: UnitStat[];
  teachers: TeacherRow[];
  pending: Submission[];
  activities: Activity[];
}

export interface OnlineUser {
  user_id: string;
  full_name: string;
  role: Role;
  unit: string;
  position: string;
  page_path: string;
  page_label: string;
  last_seen_at: string;
}

export interface OnlineUsersResponse {
  total: number;
  users: OnlineUser[];
}
