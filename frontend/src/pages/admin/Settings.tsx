import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, UploadCloud, Loader2, BellRing, Send, PenLine, Building2, Trash2, FileText } from "lucide-react";
import { GlassCard, PageHeader, Skeleton, btnPrimary, btnGhost, inputCls, EmptyState } from "@/components/common";
import { brandingQueryKey } from "@/hooks/useBranding";
import { apiDelete, apiGet, apiPost, apiPut, apiUpload } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CertificateSettings, ReminderPreview, ReminderRunOut } from "@/lib/types";

function BrandingForm({ initial }: { initial: CertificateSettings }) {
  const qc = useQueryClient();
  const [appName, setAppName] = useState(initial.app_name ?? "THI Learning Ecosystem");
  const [appSubtitle, setAppSubtitle] = useState(initial.app_subtitle ?? "YPI Tunas Harapan Ilahi");
  const [institutionName, setInstitutionName] = useState(initial.institution_name ?? "YPI Tunas Harapan Ilahi");
  const logoRef = useRef<HTMLInputElement>(null);

  const syncBranding = (s: CertificateSettings) => {
    qc.setQueryData(["cert-settings"], s);
    void qc.invalidateQueries({ queryKey: brandingQueryKey });
  };

  const save = useMutation({
    mutationFn: () =>
      apiPut<CertificateSettings>("/admin/settings/certificate", {
        signer_name: initial.signer_name,
        signer_title: initial.signer_title,
        app_name: appName,
        app_subtitle: appSubtitle,
        institution_name: institutionName,
      }),
    onSuccess: (s) => { syncBranding(s); toast.success("Identitas aplikasi disimpan"); },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan identitas aplikasi")),
  });

  const uploadLogo = useMutation({
    mutationFn: (f: File) => {
      const form = new FormData();
      form.append("file", f);
      return apiUpload<CertificateSettings>("/admin/settings/logo", form);
    },
    onSuccess: (s) => { syncBranding(s); toast.success("Logo lembaga berhasil diunggah"); },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah logo lembaga")),
  });

  const removeLogo = useMutation({
    mutationFn: () => apiDelete<CertificateSettings>("/admin/settings/logo"),
    onSuccess: (s) => { syncBranding(s); toast.success("Logo lembaga dikembalikan ke default"); },
    onError: (e) => toast.error(errMsg(e, "Gagal menghapus logo lembaga")),
  });

  return (
    <GlassCard className="p-5 sm:p-6" data-testid="settings-branding-card">
      <p className="overline flex items-center gap-1.5"><Building2 className="size-3.5" /> Master Aplikasi</p>
      <h2 className="mt-1 text-lg font-bold">Logo Lembaga &amp; Identitas Aplikasi</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Logo dan identitas ini akan tampil pada halaman Login, sidebar aplikasi, dan bagian header setiap sertifikat PDF.
      </p>

      <div className="mt-5 grid gap-4">
        <div className="rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
          <p className="text-sm font-semibold">Logo Lembaga</p>
          <p className="text-xs text-muted-foreground">PNG berlatar transparan disarankan · maks 3 MB</p>
          <div className="mt-3 grid h-28 place-items-center rounded-xl border border-dashed border-border bg-white p-2" data-testid="settings-logo-preview">
            {initial.has_logo && initial.logo_url
              ? <img src={initial.logo_url} alt="Logo Lembaga" className="max-h-24 object-contain" />
              : <span className="text-xs text-slate-500">Belum ada logo lembaga (menggunakan ikon default)</span>}
          </div>
          <input
            ref={logoRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            data-testid="settings-logo-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo.mutate(f); e.target.value = ""; }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnGhost} disabled={uploadLogo.isPending} onClick={() => logoRef.current?.click()} data-testid="settings-logo-upload-btn">
              {uploadLogo.isPending ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />}
              {initial.has_logo ? "Ganti logo" : "Unggah logo"}
            </button>
            {initial.has_logo && (
              <button
                type="button"
                className={cn(btnGhost, "text-rose-600 hover:bg-rose-500/10 dark:text-rose-300")}
                disabled={removeLogo.isPending}
                onClick={() => removeLogo.mutate()}
                data-testid="settings-logo-delete-btn"
              >
                {removeLogo.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Hapus logo
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Nama Aplikasi
            <input value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="THI Learning Ecosystem" className={cn(inputCls, "mt-1.5")} data-testid="settings-app-name-input" />
          </label>
          <label className="block text-sm font-semibold">Subjudul Aplikasi
            <input value={appSubtitle} onChange={(e) => setAppSubtitle(e.target.value)} placeholder="YPI Tunas Harapan Ilahi" className={cn(inputCls, "mt-1.5")} data-testid="settings-app-subtitle-input" />
          </label>
        </div>

        <label className="block text-sm font-semibold">Nama Lembaga
          <input value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} placeholder="YPI Tunas Harapan Ilahi" className={cn(inputCls, "mt-1.5")} data-testid="settings-institution-name-input" />
        </label>

        <button type="button" className={cn(btnPrimary, "w-fit")} disabled={!appName.trim() || save.isPending} onClick={() => save.mutate()} data-testid="settings-branding-save-btn">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan Identitas
        </button>
      </div>
    </GlassCard>
  );
}

function SignerForm({ initial }: { initial: CertificateSettings }) {
  const qc = useQueryClient();
  const [name, setName] = useState(initial.signer_name);
  const [title, setTitle] = useState(initial.signer_title);
  const [certHeaderText, setCertHeaderText] = useState(initial.cert_header_text ?? "");
  const [certTitleOnline, setCertTitleOnline] = useState(initial.cert_title_online ?? "SERTIFIKAT KELULUSAN");
  const [certTitleOffline, setCertTitleOffline] = useState(initial.cert_title_offline ?? "SERTIFIKAT PELATIHAN");
  const [certIntroText, setCertIntroText] = useState(initial.cert_intro_text ?? "Diberikan kepada");
  const [certBodyOnline, setCertBodyOnline] = useState(initial.cert_body_online ?? "");
  const [certBodyOffline, setCertBodyOffline] = useState(initial.cert_body_offline ?? "");
  const [certSignerLabel, setCertSignerLabel] = useState(initial.cert_signer_label ?? "Mengetahui,");
  const [certFooterNote, setCertFooterNote] = useState(initial.cert_footer_note ?? "Pindai untuk verifikasi keaslian");
  const [sigVersion, setSigVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: () =>
      apiPut<CertificateSettings>("/admin/settings/certificate", {
        signer_name: name,
        signer_title: title,
        cert_header_text: certHeaderText,
        cert_title_online: certTitleOnline,
        cert_title_offline: certTitleOffline,
        cert_intro_text: certIntroText,
        cert_body_online: certBodyOnline,
        cert_body_offline: certBodyOffline,
        cert_signer_label: certSignerLabel,
        cert_footer_note: certFooterNote,
      }),
    onSuccess: (s) => { qc.setQueryData(["cert-settings"], s); toast.success("Pengaturan sertifikat PDF disimpan"); },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan")),
  });

  const upload = useMutation({
    mutationFn: (f: File) => { const form = new FormData(); form.append("file", f); return apiUpload<CertificateSettings>("/admin/settings/signature", form); },
    onSuccess: (s) => { qc.setQueryData(["cert-settings"], s); setSigVersion((v) => v + 1); toast.success("Tanda tangan diunggah"); },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah tanda tangan")),
  });

  const valid = name.trim().length >= 3 && title.trim().length >= 3;

  return (
    <GlassCard className="p-5 sm:p-6" data-testid="settings-signer-card">
      <p className="overline flex items-center gap-1.5"><PenLine className="size-3.5" /> Sertifikat PDF</p>
      <h2 className="mt-1 text-lg font-bold">Penanda Tangan &amp; Teks Sertifikat</h2>
      <p className="mt-1 text-sm text-muted-foreground">Nama, jabatan, tanda tangan, dan teks ini tercetak di setiap PDF sertifikat, termasuk sertifikat lama saat diunduh ulang.</p>
      <div className="mt-5 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Nama lengkap &amp; gelar
            <input value={name} onChange={(e) => setName(e.target.value)} className={cn(inputCls, "mt-1.5")} data-testid="settings-signer-name-input" />
          </label>
          <label className="block text-sm font-semibold">Jabatan penanda tangan
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={cn(inputCls, "mt-1.5")} data-testid="settings-signer-title-input" />
          </label>
        </div>

        <div className="rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
          <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold"><FileText className="size-4 text-brand" /> Kustomisasi Teks Sertifikat</p>
          <div className="grid gap-3">
            <label className="block text-xs font-semibold">Teks Header Lembaga (atas)
              <input value={certHeaderText} onChange={(e) => setCertHeaderText(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-header-input" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">Judul Sertifikat Online
                <input value={certTitleOnline} onChange={(e) => setCertTitleOnline(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-title-online-input" />
              </label>
              <label className="block text-xs font-semibold">Judul Sertifikat Pelatihan Offline
                <input value={certTitleOffline} onChange={(e) => setCertTitleOffline(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-title-offline-input" />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">Teks Pembuka Penerima
                <input value={certIntroText} onChange={(e) => setCertIntroText(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-intro-input" />
              </label>
              <label className="block text-xs font-semibold">Label Atas Tanda Tangan
                <input value={certSignerLabel} onChange={(e) => setCertSignerLabel(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-signer-label-input" />
              </label>
            </div>
            <label className="block text-xs font-semibold">Teks Keterangan Lulus Kursus (Online)
              <input value={certBodyOnline} onChange={(e) => setCertBodyOnline(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-body-online-input" />
            </label>
            <label className="block text-xs font-semibold">Teks Keterangan Pelatihan (Offline)
              <input value={certBodyOffline} onChange={(e) => setCertBodyOffline(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-body-offline-input" />
            </label>
            <label className="block text-xs font-semibold">Catatan Bawah QR Code
              <input value={certFooterNote} onChange={(e) => setCertFooterNote(e.target.value)} className={cn(inputCls, "mt-1")} data-testid="settings-cert-footer-input" />
            </label>
          </div>
        </div>

        <button type="button" className={cn(btnPrimary, "w-fit")} disabled={!valid || save.isPending} onClick={() => save.mutate()} data-testid="settings-signer-save-btn">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan Sertifikat
        </button>

        <div className="rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
          <p className="text-sm font-semibold">Scan tanda tangan</p>
          <p className="text-xs text-muted-foreground">PNG berlatar transparan paling rapi · maks 3 MB</p>
          <div className="mt-3 grid h-28 place-items-center rounded-xl border border-dashed border-border bg-white" data-testid="settings-signature-preview">
            {initial.has_signature
              ? <img src={`/api/admin/settings/signature?v=${sigVersion}-${initial.updated_at ?? ""}`} alt="Tanda tangan" className="max-h-24 object-contain" />
              : <span className="text-xs text-slate-500">Belum ada tanda tangan</span>}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" data-testid="settings-signature-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
          <button type="button" className={cn(btnGhost, "mt-3")} disabled={upload.isPending} onClick={() => fileRef.current?.click()} data-testid="settings-signature-upload-btn">
            {upload.isPending ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />} {initial.has_signature ? "Ganti tanda tangan" : "Unggah tanda tangan"}
          </button>
        </div>
      </div>
    </GlassCard>
  );
}

function Reminders() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["reminders-preview"], queryFn: () => apiGet<ReminderPreview>("/admin/reminders/preview") });
  const run = useMutation({
    mutationFn: () => apiPost<ReminderRunOut>("/admin/reminders/run"),
    onSuccess: () => {
      toast.success("Pengingat sedang dikirim di latar belakang");
      window.setTimeout(() => qc.invalidateQueries({ queryKey: ["reminders-preview"] }), 4000);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menjalankan pengingat")),
  });
  if (isLoading || !data) return <Skeleton className="h-72" />;
  return (
    <GlassCard className="p-5 sm:p-6" data-testid="settings-reminder-card">
      <p className="overline flex items-center gap-1.5"><BellRing className="size-3.5" /> Pengingat Email</p>
      <h2 className="mt-1 text-lg font-bold">Tenggat H-3 · setiap hari 07.00 WIB</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Setiap guru menerima satu email ringkasan berisi tugas yang belum dikumpulkan / perlu revisi dan batas kelulusan kursus yang jatuh tempo 3 hari lagi.
        Dikirim lewat <strong data-testid="settings-email-mode">{data.email_mode === "smtp" ? "SMTP Gmail sekolah" : "SMTP belum dikonfigurasi"}</strong>.
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">Tenggat yang dipantau: <strong>{fmtDate(data.due_date)}</strong> · <span data-testid="settings-reminder-count">{data.recipients.length}</span> penerima</p>
        <button type="button" className={btnGhost} disabled={run.isPending || !data.recipients.length} onClick={() => run.mutate()} data-testid="settings-reminder-run-btn">
          {run.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Kirim sekarang
        </button>
      </div>
      <div className="mt-4 grid gap-2" data-testid="settings-reminder-list">
        {data.recipients.length ? data.recipients.map((r) => (
          <div key={r.email} className="rounded-xl border border-border bg-white/40 p-3 text-sm dark:bg-white/5">
            <p className="font-semibold">{r.full_name} <span className="ml-1 text-xs font-normal text-muted-foreground">{r.unit} · {r.email}</span></p>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{r.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )) : <EmptyState title="Tidak ada tenggat H-3 hari ini" text="Email hanya dikirim bila ada tugas atau batas kursus yang jatuh tempo 3 hari lagi." testId="settings-reminder-empty" />}
      </div>
      {data.last_run && (
        <p className="mt-4 text-xs text-muted-foreground" data-testid="settings-reminder-last-run">
          Pengiriman terakhir {fmtDate(data.last_run.at, true)}: {data.last_run.sent} terkirim, {data.last_run.skipped} dilewati, {data.last_run.failed} gagal
          {data.last_run.note && <span className="block text-rose-600 dark:text-rose-300">{data.last_run.note}</span>}
        </p>
      )}
    </GlassCard>
  );
}

export default function Settings() {
  const { data } = useQuery({ queryKey: ["cert-settings"], queryFn: () => apiGet<CertificateSettings>("/admin/settings/certificate") });
  return (
    <>
      <PageHeader overline="Admin" title="Pengaturan" subtitle="Atur logo lembaga, identitas aplikasi, teks & penanda tangan sertifikat PDF, serta pengingat tenggat." />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          {data ? <BrandingForm key={`brand-${data.updated_at ?? "init"}`} initial={data} /> : <Skeleton className="h-80" />}
          {data ? <SignerForm key={`signer-${data.updated_at ?? "init"}`} initial={data} /> : <Skeleton className="h-96" />}
        </div>
        <Reminders />
      </div>
    </>
  );
}
