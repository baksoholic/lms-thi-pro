import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleDashed, HardDrive, KeyRound, ShieldCheck, Loader2, ExternalLink, Mail } from "lucide-react";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { GlassCard, PageHeader, Skeleton, btnGhost } from "@/components/common";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ConfigItem, DriveCheck, IntegrationStatus } from "@/lib/types";

function Items({ items, testPrefix }: { items: ConfigItem[]; testPrefix: string }) {
  return (
    <ul className="mt-4 grid gap-1.5 text-sm">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-2" data-testid={`${testPrefix}-${i.name.toLowerCase()}`}>
          {i.is_set ? <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" /> : <CircleDashed className="size-4 text-muted-foreground" />}
          <span className="font-mono text-xs">{i.name}</span>
          <span className={cn("ml-auto text-xs font-semibold", i.is_set ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>{i.is_set ? "terisi" : "belum"}</span>
        </li>
      ))}
    </ul>
  );
}

function Pill({ ok, on, off, testId }: { ok: boolean; on: string; off: string; testId: string }) {
  return (
    <span data-testid={testId} className={cn("rounded-full px-2.5 py-1 text-xs font-bold", ok ? "bg-emerald-600 text-white" : "bg-gold-soft text-amber-800 dark:text-gold")}>
      {ok ? on : off}
    </span>
  );
}

export default function Integrations() {
  const { data, isLoading } = useQuery({ queryKey: ["integrations"], queryFn: () => apiGet<IntegrationStatus>("/admin/integrations") });
  const check = useMutation({ mutationFn: () => apiPost<DriveCheck>("/admin/integrations/drive/check") });

  return (
    <>
      <PageHeader overline="Admin" title="Status Integrasi" subtitle="Pantau kesiapan SSO HRMS THI, penyimpanan Google Drive, dan login Google cadangan. Nilai rahasia tidak pernah ditampilkan." />
      {isLoading || !data ? <Skeleton className="h-64" /> : (
        <div className="grid gap-6 md:grid-cols-2">
          <GlassCard className="p-5" data-testid="integration-hrms-card">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-brand" /> SSO HRMS THI</p>
              <Pill ok={!data.hrms_mock_mode} on="Produksi" off="Mode simulasi" testId="integration-hrms-mode" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.hrms_mock_mode
                ? data.hrms_ready ? "Data dari tim IT sudah lengkap. Tinggal ubah HRMS_MOCK_MODE menjadi false." : "Menunggu client ID, client secret, dan kunci token dari tim IT."
                : "Login memakai server hrms.thi.web.id asli."}
            </p>
            <Items items={data.hrms_items} testPrefix="integration-hrms" />
            <p className="mt-4 text-xs text-muted-foreground">Redirect URI yang didaftarkan di HRMS:</p>
            <p className="mt-1 break-all rounded-lg bg-white/50 px-2 py-1 font-mono text-xs dark:bg-white/5" data-testid="integration-hrms-callback">{data.hrms_callback_url || "-"}</p>
          </GlassCard>

          <GlassCard className="p-5" data-testid="integration-drive-card">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-bold"><HardDrive className="size-5 text-brand" /> Google Drive</p>
              <Pill ok={data.drive_configured} on="Aktif" off="Penyimpanan LMS" testId="integration-drive-mode" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.drive_configured ? "Tugas baru diunggah ke Drive akun sekolah." : "Tugas tersimpan di penyimpanan aplikasi sampai kredensial OAuth dari tim IT diisi. ID folder boleh dikosongkan, folder akan dibuat otomatis."}
            </p>
            <Items items={data.drive_items} testPrefix="integration-drive" />
            <button type="button" className={cn(btnGhost, "mt-4 w-full")} disabled={!data.drive_configured || check.isPending} onClick={() => check.mutate()} data-testid="integration-drive-check-btn">
              {check.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Uji koneksi Drive
            </button>
            {check.data && (
              <p className={cn("mt-3 rounded-xl p-3 text-xs font-semibold", check.data.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200")} data-testid="integration-drive-check-result">
                {check.data.message}
                {check.data.folder_link && <a href={check.data.folder_link} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 underline">Buka folder <ExternalLink className="size-3" /></a>}
              </p>
            )}
          </GlassCard>

          <GlassCard className="p-5" data-testid="integration-smtp-card">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-bold"><Mail className="size-5 text-brand" /> Email SMTP Gmail</p>
              <Pill ok={data.email_mode === "smtp"} on="SMTP aktif" off="Email Emergent" testId="integration-smtp-mode" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.email_mode === "smtp"
                ? "Pengingat dikirim dari akun Gmail sekolah (batas Gmail ±500 email/hari)."
                : "Sampai App Password Gmail diisi, pengingat dikirim dari hey@emergentagent.com dengan alamat balasan ke email sekolah. Server: smtp.gmail.com:587, akun ypitunasharapanilahi@gmail.com."}
            </p>
            <Items items={data.smtp_items} testPrefix="integration-smtp" />
            <p className="mt-4 text-xs text-muted-foreground">Balasan guru diterima di:</p>
            <p className="mt-1 rounded-lg bg-white/50 px-2 py-1 font-mono text-xs dark:bg-white/5" data-testid="integration-reply-to">{data.reply_to}</p>
          </GlassCard>

          <GlassCard className="p-5" data-testid="integration-google-card">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-bold"><SiGoogle size={16} /> Login Google Admin</p>
              <Pill ok={data.google_admin_login} on="Aktif" off="Nonaktif" testId="integration-google-mode" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Hanya email Google berikut yang bisa masuk lewat tombol cadangan, yaitu email admin aktif yang tersinkron dari HRMS:</p>
            <ul className="mt-4 grid gap-1.5" data-testid="integration-admin-emails">
              {data.admin_emails.map((e) => <li key={e} className="rounded-lg bg-white/50 px-2.5 py-1.5 font-mono text-xs dark:bg-white/5">{e}</li>)}
            </ul>
          </GlassCard>
        </div>
      )}
    </>
  );
}
