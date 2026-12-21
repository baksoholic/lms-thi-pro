import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, UploadCloud, Loader2, BellRing, Send, PenLine } from "lucide-react";
import { GlassCard, PageHeader, Skeleton, btnPrimary, btnGhost, inputCls, EmptyState } from "@/components/common";
import { apiGet, apiPost, apiPut, apiUpload } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CertificateSettings, ReminderPreview, ReminderRunOut } from "@/lib/types";

function SignerForm({ initial }: { initial: CertificateSettings }) {
  const qc = useQueryClient();
  const [name, setName] = useState(initial.signer_name);
  const [title, setTitle] = useState(initial.signer_title);
  const [sigVersion, setSigVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: () => apiPut<CertificateSettings>("/admin/settings/certificate", { signer_name: name, signer_title: title }),
    onSuccess: (s) => { qc.setQueryData(["cert-settings"], s); toast.success("Penanda tangan sertifikat disimpan"); },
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
      <h2 className="mt-1 text-lg font-bold">Penanda Tangan</h2>
      <p className="mt-1 text-sm text-muted-foreground">Nama, jabatan, dan tanda tangan ini tercetak di setiap PDF sertifikat, termasuk sertifikat lama saat diunduh ulang.</p>
      <div className="mt-5 grid gap-4">
        <label className="block text-sm font-semibold">Nama lengkap & gelar
          <input value={name} onChange={(e) => setName(e.target.value)} className={cn(inputCls, "mt-1.5")} data-testid="settings-signer-name-input" />
        </label>
        <label className="block text-sm font-semibold">Jabatan
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={cn(inputCls, "mt-1.5")} data-testid="settings-signer-title-input" />
        </label>
        <button type="button" className={cn(btnPrimary, "w-fit")} disabled={!valid || save.isPending} onClick={() => save.mutate()} data-testid="settings-signer-save-btn">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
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
        Dikirim lewat <strong data-testid="settings-email-mode">{data.email_mode === "smtp" ? "SMTP Gmail sekolah" : "email Emergent (balasan ke ypitunasharapanilahi@gmail.com)"}</strong>.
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
      <PageHeader overline="Admin" title="Pengaturan" subtitle="Atur penanda tangan sertifikat PDF dan pantau pengingat tenggat untuk guru." />
      <div className="grid gap-6 lg:grid-cols-2">
        {data ? <SignerForm key={data.updated_at ?? "init"} initial={data} /> : <Skeleton className="h-96" />}
        <Reminders />
      </div>
    </>
  );
}
