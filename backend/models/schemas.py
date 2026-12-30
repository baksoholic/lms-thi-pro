"""Pydantic v2 schemas. Every model here has a hand-written TS twin in frontend/src/lib/types.ts."""
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

Unit = str
Role = Literal["guru", "fasilitator", "viewer", "admin", "superadmin"]
SubmissionStatus = Literal["menunggu_review", "perlu_revisi", "selesai"]
DEFAULT_UNITS: list[str] = ["TKIT", "SDIT", "SMPIT", "SMAIT"]
UNITS: list[str] = DEFAULT_UNITS


def new_id() -> str:
    return str(uuid.uuid4())


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


# ---------- users ----------
class User(BaseModel):
    id: str = Field(default_factory=new_id)
    employee_id: str
    full_name: str
    email: str
    unit: Unit
    position: str
    role: Role
    is_active: bool = True
    last_login_at: Optional[datetime] = None
    has_password: bool = False
    google_email: Optional[str] = None
    google_verified_at: Optional[datetime] = None


class HrmsEmployee(BaseModel):
    """Simulated HRMS directory record (mock SSO only)."""
    employee_id: str
    full_name: str
    email: str
    unit: Unit
    position: str
    role: Role
    is_active: bool
    provisioned: bool = False


class MockAuthorizeIn(BaseModel):
    state: str
    employee_id: str


class RedirectOut(BaseModel):
    redirect_url: str


class AuthConfig(BaseModel):
    hrms_ready: bool
    hrms_url: str
    password_login_enabled: bool = True
    google_login_enabled: bool = False
    drive_enabled: bool


class PasswordLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class ChangePasswordIn(BaseModel):
    current_password: str = ""
    new_password: str = Field(min_length=8, max_length=200)


class UserCreateIn(BaseModel):
    employee_id: str = Field(min_length=2, max_length=60)
    full_name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=4, max_length=200)
    unit: Unit
    position: str = Field(min_length=2, max_length=120)
    role: Role = "viewer"
    password: str = Field(default="", max_length=200)
    is_active: bool = True


class UserRoleIn(BaseModel):
    role: Role


class UserStatusIn(BaseModel):
    is_active: bool


class UserUpdateIn(BaseModel):
    employee_id: str = Field(min_length=2, max_length=60)
    full_name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=4, max_length=200)
    unit: Unit
    position: str = Field(min_length=2, max_length=120)


class HrmsSyncOut(BaseModel):
    fetched: int
    created: int
    updated: int
    skipped: int
    message: str


class ConfigItem(BaseModel):
    name: str
    is_set: bool
    source: Literal["db", "env", "none"] = "none"
    is_secret: bool = False


class IntegrationStatus(BaseModel):
    hrms_ready: bool
    hrms_items: list[ConfigItem]
    hrms_callback_url: str
    drive_configured: bool
    drive_items: list[ConfigItem]
    admin_emails: list[str]
    email_mode: Literal["smtp", "unconfigured"]
    smtp_items: list[ConfigItem]
    reply_to: str
    values: dict[str, str] = Field(default_factory=dict)
    updated_at: Optional[datetime] = None


class IntegrationUpdateIn(BaseModel):
    values: dict[str, Optional[str]] = Field(default_factory=dict)


class DriveCheck(BaseModel):
    ok: bool
    message: str
    folder_link: Optional[str] = None


class CertificateVerify(BaseModel):
    valid: bool
    serial: str
    user_name: str
    unit: str
    course_title: str
    score: Optional[int] = None
    issued_at: datetime
    source: Literal["online", "offline"] = "online"
    training_date: Optional[str] = None
    instructor: Optional[str] = None
    duration_hours: Optional[float] = None


class CertificateSettingsIn(BaseModel):
    signer_name: str = Field(min_length=3, max_length=120)
    signer_title: str = Field(min_length=3, max_length=160)
    app_name: Optional[str] = Field(default=None, max_length=60)
    app_subtitle: Optional[str] = Field(default=None, max_length=80)
    institution_name: Optional[str] = Field(default=None, max_length=160)
    cert_header_text: Optional[str] = Field(default=None, max_length=200)
    cert_title_online: Optional[str] = Field(default=None, max_length=100)
    cert_title_offline: Optional[str] = Field(default=None, max_length=100)
    cert_intro_text: Optional[str] = Field(default=None, max_length=100)
    cert_body_online: Optional[str] = Field(default=None, max_length=240)
    cert_body_offline: Optional[str] = Field(default=None, max_length=240)
    cert_signer_label: Optional[str] = Field(default=None, max_length=80)
    cert_footer_note: Optional[str] = Field(default=None, max_length=120)


class CertificateSettings(CertificateSettingsIn):
    has_signature: bool
    has_logo: bool = False
    logo_url: Optional[str] = None
    updated_at: Optional[datetime] = None


class BrandingOut(BaseModel):
    app_name: str
    app_subtitle: str
    institution_name: str
    has_logo: bool
    logo_url: Optional[str] = None
    updated_at: Optional[datetime] = None


class ReminderRecipient(BaseModel):
    full_name: str
    email: str
    unit: str
    items: list[str]


class ReminderRun(BaseModel):
    run_id: str
    due_date: str
    sent: int
    skipped: int
    failed: int
    note: Optional[str] = None
    at: datetime


class ReminderPreview(BaseModel):
    due_date: str
    email_mode: Literal["smtp", "unconfigured"]
    recipients: list[ReminderRecipient]
    last_run: Optional[ReminderRun] = None


class ReminderRunOut(BaseModel):
    accepted: bool
    run_id: str


class ActivityLogOut(BaseModel):
    id: str
    user_id: str
    user_name: str
    employee_id: str
    unit: str
    role: str
    email: str
    kind: str
    text: str
    at: datetime


class ActivityLogsPage(BaseModel):
    items: list[ActivityLogOut]
    total: int


class UnitIn(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    is_active: bool = True
    order: int = 0


class UnitItem(UnitIn):
    id: str
    user_count: int = 0
    source: str = "hrms"


class CollectionStat(BaseModel):
    name: str
    count: int


class DatabaseStatsOut(BaseModel):
    db_name: str
    total_documents: int
    collections: list[CollectionStat]


class DatabaseRestoreOut(BaseModel):
    ok: bool
    collections_restored: int
    documents_restored: int
    backup_created_at: Optional[str] = None


# ---------- courses ----------
class Question(BaseModel):
    id: str = Field(default_factory=new_id)
    type: Literal["mcq", "essay"] = "mcq"
    prompt: str
    options: list[str] = []
    correct_index: Optional[int] = None
    explanation: str = ""
    model_answer: str = ""


class PublicQuestion(BaseModel):
    id: str
    type: Literal["mcq", "essay"]
    prompt: str
    options: list[str] = []


class Assignment(BaseModel):
    title: str
    instructions: str = ""
    due_date: Optional[str] = None  # YYYY-MM-DD


class ModuleMaterial(BaseModel):
    id: str = Field(default_factory=new_id)
    filename: str
    content_type: str
    size: int
    storage: Literal["google_drive", "app_storage"]
    drive_file_id: Optional[str] = None
    drive_link: Optional[str] = None
    storage_path: Optional[str] = None


class Module(BaseModel):
    id: str = Field(default_factory=new_id)
    title: str
    description: str = ""
    video_url: str = ""
    content: str = ""
    duration_minutes: int = 15
    assignment: Optional[Assignment] = None
    materials: list[ModuleMaterial] = []
    quiz: list[Question] = []


class CourseIn(BaseModel):
    title: str = Field(min_length=3)
    description: str = ""
    category: str = "Pedagogik"
    units: list[Unit] = Field(min_length=1)
    target_positions: list[str] = []
    thumbnail: str = ""
    passing_grade: int = Field(default=75, ge=1, le=100)
    max_attempts: int = Field(default=3, ge=1, le=10)
    final_duration_minutes: int = Field(default=20, ge=1, le=180)
    deadline: Optional[str] = None
    is_active: bool = True
    modules: list[Module] = []
    final_questions: list[Question] = []


class Course(CourseIn):
    id: str = Field(default_factory=new_id)
    created_by: Optional[str] = None
    created_by_name: Optional[str] = None
    created_at: datetime = Field(default_factory=now_utc)


class CourseSummary(BaseModel):
    id: str
    title: str
    description: str
    category: str
    units: list[str]
    target_positions: list[str] = []
    thumbnail: str
    deadline: Optional[str]
    is_active: bool
    module_count: int
    completed_modules: int
    progress: int
    graduation_status: Literal["belum_mulai", "berjalan", "lulus"]
    best_final_score: Optional[int] = None
    created_by: Optional[str] = None
    created_by_name: Optional[str] = None


class FileMeta(BaseModel):
    filename: str
    content_type: str
    size: int
    storage: Literal["google_drive", "app_storage"]
    drive_file_id: Optional[str] = None
    drive_link: Optional[str] = None


class Submission(BaseModel):
    id: str
    user_id: str
    user_name: str
    user_unit: str
    course_id: str
    course_title: str
    module_id: str
    module_title: str
    assignment_title: str
    file: FileMeta
    note: str = ""
    status: SubmissionStatus
    grade: Optional[int] = None
    feedback: str = ""
    submitted_at: datetime
    reviewed_at: Optional[datetime] = None


class ModuleView(BaseModel):
    id: str
    title: str
    description: str
    video_url: str
    content: str
    duration_minutes: int
    assignment: Optional[Assignment]
    materials: list[ModuleMaterial] = []
    quiz: list[PublicQuestion]
    completed: bool
    submission: Optional[Submission]
    quiz_best: Optional[int]
    quiz_attempts: int


class Certificate(BaseModel):
    id: str
    serial: str
    user_id: str
    user_name: str
    employee_id: str
    unit: str
    course_id: str
    course_title: str
    score: Optional[int] = None
    issued_at: datetime
    source: Literal["online", "offline"] = "online"
    offline_training_id: Optional[str] = None
    training_date: Optional[str] = None
    instructor: Optional[str] = None
    duration_hours: Optional[float] = None
    hrms_sync_status: Optional[str] = None
    hrms_synced_at: Optional[datetime] = None
    hrms_sync_error: Optional[str] = None


class OfflineTrainingIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    training_date: str = Field(min_length=3, max_length=120)
    instructor: str = Field(min_length=2, max_length=160)
    duration_hours: float = Field(gt=0, le=500)
    location: str = Field(default="", max_length=200)
    user_ids: list[str] = Field(min_length=1)


class OfflineTrainingOut(BaseModel):
    id: str
    title: str
    training_date: str
    instructor: str
    duration_hours: float
    location: str = ""
    created_by: str
    created_at: datetime
    certificates: list[Certificate] = Field(default_factory=list)


class Requirements(BaseModel):
    materials_done: bool
    assignments_done: bool
    final_passed: bool


class ActiveAttempt(BaseModel):
    id: str
    expires_at: datetime


class CourseDetail(CourseSummary):
    passing_grade: int
    max_attempts: int
    final_duration_minutes: int
    final_question_count: int
    final_attempts_used: int
    requirements: Requirements
    modules: list[ModuleView]
    certificate: Optional[Certificate]
    active_attempt: Optional[ActiveAttempt]


# ---------- learning ----------
class QuizSubmitIn(BaseModel):
    answers: dict[str, str]  # question_id -> option index (as string) or essay text


class QuestionResult(BaseModel):
    question_id: str
    type: Literal["mcq", "essay"]
    correct: Optional[bool]
    score: Optional[int]
    feedback: str
    correct_index: Optional[int] = None
    model_answer: str = ""


class QuizResult(BaseModel):
    score: int
    attempts: int
    results: list[QuestionResult]


class FinalStart(BaseModel):
    attempt_id: str
    started_at: datetime
    expires_at: datetime
    duration_minutes: int
    passing_grade: int
    attempts_used: int
    max_attempts: int
    questions: list[PublicQuestion]


class FinalSubmitIn(BaseModel):
    answers: dict[str, str]


class FinalResult(BaseModel):
    score: int
    passed: bool
    correct_count: int
    total: int
    attempts_used: int
    max_attempts: int
    graduation_status: Literal["belum_mulai", "berjalan", "lulus"]
    certificate: Optional[Certificate]


class ReviewIn(BaseModel):
    status: Literal["perlu_revisi", "selesai"]
    grade: Optional[int] = Field(default=None, ge=0, le=100)
    feedback: str = ""


# ---------- dashboards ----------
class Activity(BaseModel):
    id: str
    kind: Literal["module", "submission", "quiz", "final", "certificate", "review", "auth", "security"]
    text: str
    at: datetime


class Deadline(BaseModel):
    course_id: str
    course_title: str
    label: str
    due_date: str
    kind: Literal["assignment", "course"]


class GuruKpis(BaseModel):
    active_courses: int
    avg_progress: int
    pending_reviews: int
    avg_test_score: Optional[int]
    graduated_courses: int


class GuruDashboard(BaseModel):
    today: str
    kpis: GuruKpis
    courses: list[CourseSummary]
    deadlines: list[Deadline]
    activities: list[Activity]


class AdminKpis(BaseModel):
    active_courses: int
    total_teachers: int
    avg_progress: int
    pending_reviews: int
    avg_test_score: Optional[int]
    graduated: int


class UnitStat(BaseModel):
    unit: str
    teachers: int
    avg_progress: int
    avg_score: Optional[int]
    graduated: int


class TeacherRow(BaseModel):
    id: str
    full_name: str
    employee_id: str
    unit: str
    position: str
    avg_progress: int
    graduated: int
    avg_score: Optional[int]
    last_login_at: Optional[datetime]


class AdminDashboard(BaseModel):
    today: str
    kpis: AdminKpis
    units: list[UnitStat]
    teachers: list[TeacherRow]
    pending: list[Submission]
    activities: list[Activity]


# ---------- presence ----------
class PresenceHeartbeatIn(BaseModel):
    page_path: str = ""
    page_label: str = ""


class OnlineUserOut(BaseModel):
    user_id: str
    full_name: str
    role: Role
    unit: str = ""
    position: str = ""
    page_path: str = ""
    page_label: str = ""
    last_seen_at: datetime


class OnlineUsersOut(BaseModel):
    total: int
    users: list[OnlineUserOut]
