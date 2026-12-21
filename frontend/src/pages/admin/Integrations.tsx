import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  CircleDashed,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Mail,
  Save,
  ShieldCheck,
  Trash2,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { GlassCard, PageHeader, Skeleton, btnGhost, btnPrimary, inputCls } from "@/components/common";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ConfigItem, DriveCheck, IntegrationStatus } from "@/lib/types";

interface FieldSpec {
  key: string;
  label: string;
  type?: "text" | "password" | "url" | "email" | "number";
  placeholder?: string;
  help?: string;
  secret?: boolean;
  copyable?: boolean;
}

const HRMS_FIELDS: FieldSpec[] = [
  { key: "HRMS_SSO_URL", label: "URL Server HRMS", type: "url", placeholder: "https://hrms.thi.web.id" },
  { key: "HRMS_CLIENT_ID", label: "Client ID", placeholder: "lms-thi-prod" },
  { key: "HRMS_CLIENT_SECRET", label: "Client Secret", type: "password", secret: true, placeholder: "Masukkan client secret dari tim IT" },
  { key: "HRMS_JWT_SECRET", label: "JWT Secret (HS256)", type: "password", secret: true, placeholder: "Kunci HS256 penanda tangan id_token" },
  {
    key: "HRMS_CALLBACK_URL",
    label: "Redirect URI / Callback URL",
    type: "url",
    placeholder: "http://localhost:3000/api/auth/hrms/callback",
    help: "Daftarkan URL ini sebagai Redirect URI di sisi server HRMS THI.",
    copyable: true,
  },
];

const DRIVE_FIELDS: FieldSpec[] = [
  { key: "GOOGLE_OAUTH_CLIENT_ID", label: "OAuth Client ID", placeholder: "xxxx.apps.googleusercontent.com" },
  { key: "GOOGLE_OAUTH_CLIENT_SECRET", label: "OAuth Client Secret", type: "password", secret: true, placeholder: "Masukkan client secret Google" },
  { key: "GOOGLE_DRIVE_REFRESH_TOKEN", label: "Refresh Token Akun Sekolah", type: "password", secret: true, placeholder: "1//0g..." },
  {
    key: "GOOGLE_DRIVE_FOLDER_ID",
    label: "ID Folder Drive (opsional)",
    placeholder: "Kosongkan agar folder dibuat otomatis",
    help: "Jika dikosongkan, LMS otomatis membuat folder \"LMS THI - Tugas Guru\".",
  },
];

const SMTP_FIELDS: FieldSpec[] = [
  { key: "SMTP_HOST", label: "SMTP Host", placeholder: "smtp.gmail.com" },
  { key: "SMTP_PORT", label: "SMTP Port", type: "number", placeholder: "587" },
  { key: "SMTP_USER", label: "Akun / Username SMTP", type: "email", placeholder: "ypitunasharapanilahi@gmail.com" },
  { key: "SMTP_FROM_EMAIL", label: "Email Pengirim (From)", type: "email", placeholder: "ypitunasharapanilahi@gmail.com" },
  { key: "EMAIL_REPLY_TO", label: "Email Balasan (Reply-To)", type: "email", placeholder: "ypitunasharapanilahi@gmail.com" },
  {
    key: "SMTP_APP_PASSWORD",
    label: "Gmail App Password",
    type: "password",
    secret: true,
    placeholder: "16 karakter App Password (bukan password Gmail biasa)",
    help: "Aktifkan 2-Step Verification di akun Google sekolah lalu buat App Password.",
  },
];

function Pill({ ok, on, off, testId }: { ok: boolean; on: string; off: string; testId: string }) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
        ok ? "bg-emerald-600 text-white" : "bg-gold-soft text-amber-800 dark:text-gold",
      )}
    >
      {ok ? on : off}
    </span>
  );
}

function SourceBadge({ item }: { item?: ConfigItem }) {
  if (!item || !item.is_set) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
        <CircleDashed className="size-3" /> belum diisi
      </span>
    );
  }
  const label = item.source === "db" ? "tersimpan di DB" : "dari .env";
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
      <CheckCircle2 className="size-3" /> {label}
    </span>
  );
}

function DynamicFields({
  fields,
  metaByKey,
  values,
  secretDrafts,
  clearedSecrets,
  onValueChange,
  onSecretChange,
  onToggleClearSecret,
  testPrefix,
}: {
  fields: FieldSpec[];
  metaByKey: Record<string, ConfigItem>;
  values: Record<string, string>;
  secretDrafts: Record<string, string>;
  clearedSecrets: Record<string, boolean>;
  onValueChange: (key: string, val: string) => void;
  onSecretChange: (key: string, val: string) => void;
  onToggleClearSecret: (key: string) => void;
  testPrefix: string;
}) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const copyValue = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("URL disalin");
    } catch {
      toast.error("Gagal menyalin");
    }
  };

  return (
    <div className="mt-4 grid gap-3.5">
      {fields.map((f) => {
        const meta = metaByKey[f.key];
        const isSecret = !!f.secret;
        const isCleared = !!clearedSecrets[f.key];
        const showPlain = !!revealed[f.key];
        const inputType = isSecret ? (showPlain ? "text" : "password") : f.type ?? "text";
        const currentVal = isSecret ? secretDrafts[f.key] ?? "" : values[f.key] ?? "";
        const placeholder = isSecret && meta?.is_set && !isCleared
          ? "•••••••• (biarkan kosong agar tidak berubah)"
          : f.placeholder;

        return (
          <div key={f.key} data-testid={`${testPrefix}-${f.key.toLowerCase()}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={`int-${f.key}`} className="text-xs font-semibold">
                {f.label} <span className="ml-1 font-mono text-[10px] font-normal text-muted-foreground">{f.key}</span>
              </label>
              <SourceBadge item={meta} />
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                id={`int-${f.key}`}
                type={inputType}
                value={currentVal}
                disabled={isSecret && isCleared}
                autoComplete="new-password"
                placeholder={placeholder}
                onChange={(e) => (isSecret ? onSecretChange(f.key, e.target.value) : onValueChange(f.key, e.target.value))}
                className={cn(inputCls, "font-mono text-xs")}
                data-testid={`${testPrefix}-input-${f.key.toLowerCase()}`}
              />
              {isSecret && (
                <button
                  type="button"
                  title={showPlain ? "Sembunyikan" : "Tampilkan"}
                  onClick={() => setRevealed((r) => ({ ...r, [f.key]: !r[f.key] }))}
                  className={cn(btnGhost, "shrink-0 px-2.5 py-2")}
                  data-testid={`${testPrefix}-toggle-${f.key.toLowerCase()}`}
                >
                  {showPlain ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              )}
              {isSecret && meta?.source === "db" && (
                <button
                  type="button"
                  title={isCleared ? "Batalkan hapus" : "Hapus nilai tersimpan di DB"}
                  onClick={() => onToggleClearSecret(f.key)}
                  className={cn(
                    btnGhost,
                    "shrink-0 px-2.5 py-2",
                    isCleared && "border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
                  )}
                  data-testid={`${testPrefix}-clear-${f.key.toLowerCase()}`}
                >
                  <Trash2 className="size-4" />
                </button>
              )}
              {f.copyable && currentVal && (
                <button
                  type="button"
                  title="Salin URL"
                  onClick={() => copyValue(currentVal)}
                  className={cn(btnGhost, "shrink-0 px-2.5 py-2")}
                  data-testid={`${testPrefix}-copy-${f.key.toLowerCase()}`}
                >
                  <Copy className="size-4" />
                </button>
              )}
            </div>
            {isSecret && isCleared && (
              <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                Nilai tersimpan di DB akan dihapus saat Anda klik Simpan (kembali ke nilai .env jika ada).
              </p>
            )}
            {f.help && <p className="mt-1 text-[11px] text-muted-foreground">{f.help}</p>}
          </div>
        );
      })}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onLabel,
  offLabel,
  onToggle,
  testId,
}: {
  label: string;
  description: string;
  checked: boolean;
  onLabel: string;
  offLabel: string;
  onToggle: () => void;
  testId: string;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white/40 p-3 dark:bg-white/5">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold">{label}</p>
        <p className="text-[11px] text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        data-testid={testId}
        className={cn(
          "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
          checked
            ? "border-emerald-500 bg-emerald-600 text-white"
            : "border-border bg-white/70 text-muted-foreground dark:bg-white/10",
        )}
      >
        <span className={cn("size-2 rounded-full", checked ? "bg-white" : "bg-muted-foreground/50")} />
        {checked ? onLabel : offLabel}
      </button>
    </div>
  );
}

function IntegrationForms({ data }: { data: IntegrationStatus }) {
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>(data.values);
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({});
  const [clearedSecrets, setClearedSecrets] = useState<Record<string, boolean>>({});
  const [savingSection, setSavingSection] = useState<string | null>(null);

  const metaByKey: Record<string, ConfigItem> = {};
  for (const item of [...data.hrms_items, ...data.drive_items, ...data.smtp_items]) {
    metaByKey[item.name] = item;
  }

  const save = useMutation({
    mutationFn: ({ section, payload }: { section: string; payload: Record<string, string | null> }) => {
      setSavingSection(section);
      return apiPut<IntegrationStatus>("/admin/integrations", { values: payload });
    },
    onSuccess: (updated, vars) => {
      qc.setQueryData(["integrations"], updated);
      qc.invalidateQueries({ queryKey: ["auth-config"] });
      qc.invalidateQueries({ queryKey: ["reminders-preview"] });
      setValues(updated.values);
      // Clear drafts for keys we just submitted so secrets don't stay in memory
      setSecretDrafts((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(vars.payload)) delete next[k];
        return next;
      });
      setClearedSecrets((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(vars.payload)) delete next[k];
        return next;
      });
      toast.success(`Konfigurasi ${vars.section} berhasil disimpan`);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan konfigurasi")),
    onSettled: () => setSavingSection(null),
  });

  const check = useMutation({ mutationFn: () => apiPost<DriveCheck>("/admin/integrations/drive/check") });

  const setVal = (key: string, val: string) => setValues((v) => ({ ...v, [key]: val }));
  const setSecret = (key: string, val: string) => {
    setClearedSecrets((c) => ({ ...c, [key]: false }));
    setSecretDrafts((d) => ({ ...d, [key]: val }));
  };
  const toggleClearSecret = (key: string) => {
    setClearedSecrets((c) => {
      const next = !c[key];
      if (next) setSecretDrafts((d) => ({ ...d, [key]: "" }));
      return { ...c, [key]: next };
    });
  };

  const buildPayload = (fields: FieldSpec[], extraKeys: string[] = []): Record<string, string | null> => {
    const payload: Record<string, string | null> = {};
    for (const k of extraKeys) payload[k] = values[k] ?? "";
    for (const f of fields) {
      if (f.secret) {
        if (clearedSecrets[f.key]) {
          payload[f.key] = null;
        } else if ((secretDrafts[f.key] ?? "").trim()) {
          payload[f.key] = secretDrafts[f.key].trim();
        }
      } else {
        payload[f.key] = values[f.key] ?? "";
      }
    }
    return payload;
  };

  const hrmsMock = values.HRMS_MOCK_MODE !== "false";

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* HRMS SSO */}
        <GlassCard className="p-5" data-testid="integration-hrms-card">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-brand" /> SSO HRMS THI</p>
            <Pill ok={!data.hrms_mock_mode} on="Produksi" off="Mode simulasi" testId="integration-hrms-mode" />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.hrms_mock_mode
              ? data.hrms_ready
                ? "Kredensial sudah lengkap. Matikan Mode Simulasi untuk memakai server HRMS produksi."
                : "Lengkapi URL, Client ID, Client Secret, dan JWT Secret dari tim IT."
              : "Login memakai server HRMS THI asli."}
          </p>

          <ToggleRow
            label="Mode Simulasi HRMS"
            description="Saat aktif, tombol login membuka halaman simulasi /mock-hrms."
            checked={hrmsMock}
            onLabel="Simulasi aktif"
            offLabel="Produksi"
            onToggle={() => setVal("HRMS_MOCK_MODE", hrmsMock ? "false" : "true")}
            testId="integration-hrms-mock-toggle"
          />

          <DynamicFields
            fields={HRMS_FIELDS}
            metaByKey={metaByKey}
            values={values}
            secretDrafts={secretDrafts}
            clearedSecrets={clearedSecrets}
            onValueChange={setVal}
            onSecretChange={setSecret}
            onToggleClearSecret={toggleClearSecret}
            testPrefix="integration-hrms"
          />

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={btnPrimary}
              disabled={save.isPending}
              onClick={() => save.mutate({ section: "SSO HRMS", payload: buildPayload(HRMS_FIELDS, ["HRMS_MOCK_MODE"]) })}
              data-testid="integration-hrms-save-btn"
            >
              {savingSection === "SSO HRMS" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan HRMS
            </button>
          </div>
        </GlassCard>

        {/* Google Drive */}
        <GlassCard className="p-5" data-testid="integration-drive-card">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold"><HardDrive className="size-5 text-brand" /> Google Drive</p>
            <Pill ok={data.drive_configured} on="Aktif" off="Penyimpanan LMS" testId="integration-drive-mode" />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.drive_configured
              ? "Tugas baru diunggah ke Google Drive akun sekolah."
              : "Tugas tersimpan di penyimpanan aplikasi sampai kredensial OAuth diisi."}
          </p>

          <DynamicFields
            fields={DRIVE_FIELDS}
            metaByKey={metaByKey}
            values={values}
            secretDrafts={secretDrafts}
            clearedSecrets={clearedSecrets}
            onValueChange={setVal}
            onSecretChange={setSecret}
            onToggleClearSecret={toggleClearSecret}
            testPrefix="integration-drive"
          />

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className={btnPrimary}
              disabled={save.isPending}
              onClick={() => save.mutate({ section: "Google Drive", payload: buildPayload(DRIVE_FIELDS) })}
              data-testid="integration-drive-save-btn"
            >
              {savingSection === "Google Drive" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan Drive
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={!data.drive_configured || check.isPending}
              onClick={() => check.mutate()}
              data-testid="integration-drive-check-btn"
            >
              {check.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Uji koneksi Drive
            </button>
          </div>
          {check.data && (
            <p
              className={cn(
                "mt-3 rounded-xl p-3 text-xs font-semibold",
                check.data.ok
                  ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
                  : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200",
              )}
              data-testid="integration-drive-check-result"
            >
              {check.data.message}
              {check.data.folder_link && (
                <a href={check.data.folder_link} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 underline">
                  Buka folder <ExternalLink className="size-3" />
                </a>
              )}
            </p>
          )}
        </GlassCard>

        {/* SMTP Gmail */}
        <GlassCard className="p-5" data-testid="integration-smtp-card">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold"><Mail className="size-5 text-brand" /> Email SMTP Gmail</p>
            <Pill ok={data.email_mode === "smtp"} on="SMTP aktif" off="Belum dikonfigurasi" testId="integration-smtp-mode" />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.email_mode === "smtp"
              ? "Pengingat dikirim dari akun Gmail sekolah (batas Gmail ±500 email/hari)."
              : "Isi App Password Gmail agar pengingat tenggat H-3 dapat dikirim dari email sekolah."}
          </p>

          <DynamicFields
            fields={SMTP_FIELDS}
            metaByKey={metaByKey}
            values={values}
            secretDrafts={secretDrafts}
            clearedSecrets={clearedSecrets}
            onValueChange={setVal}
            onSecretChange={setSecret}
            onToggleClearSecret={toggleClearSecret}
            testPrefix="integration-smtp"
          />

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={btnPrimary}
              disabled={save.isPending}
              onClick={() => save.mutate({ section: "SMTP Gmail", payload: buildPayload(SMTP_FIELDS) })}
              data-testid="integration-smtp-save-btn"
            >
              {savingSection === "SMTP Gmail" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan SMTP
            </button>
          </div>
        </GlassCard>

        {/* Super Admin Accounts */}
        <GlassCard className="p-5" data-testid="integration-superadmin-card">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold"><UserCog className="size-5 text-brand" /> Akun Super Admin</p>
            <Pill ok={data.admin_emails.length > 0} on={`${data.admin_emails.length} aktif`} off="Belum ada" testId="integration-superadmin-mode" />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Akun aktif dengan peran <strong>superadmin</strong> yang dapat mengelola kursus, review tugas, pelatihan offline, dan konfigurasi integrasi sistem:
          </p>
          <ul className="mt-4 grid gap-1.5" data-testid="integration-admin-emails">
            {data.admin_emails.map((e) => (
              <li key={e} className="rounded-lg bg-white/50 px-2.5 py-1.5 font-mono text-xs dark:bg-white/5">{e}</li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            Super Admin dapat masuk melalui form email &amp; kata sandi di halaman login, atau melalui SSO HRMS THI.
          </p>
        </GlassCard>
      </div>

      <p className="text-xs text-muted-foreground">
        Nilai yang disimpan melalui halaman ini tersimpan di database (prioritas lebih tinggi dari file <code>.env</code>). Kolom rahasia bersifat write-only dan tidak pernah dikirim ulang ke browser.
        {data.updated_at && <> Terakhir diperbarui: <strong>{fmtDate(data.updated_at, true)}</strong>.</>}
      </p>
    </div>
  );
}

export default function Integrations() {
  const { data, isLoading } = useQuery({
    queryKey: ["integrations"],
    queryFn: () => apiGet<IntegrationStatus>("/admin/integrations"),
  });

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Integrasi Sistem"
        subtitle="Atur langsung konfigurasi SSO HRMS THI, Google Drive, dan SMTP Gmail. Nilai rahasia tidak pernah ditampilkan kembali."
      />
      {isLoading || !data ? <Skeleton className="h-64" /> : <IntegrationForms data={data} />}
    </>
  );
}
