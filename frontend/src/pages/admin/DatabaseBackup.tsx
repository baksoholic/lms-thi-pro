import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Database, Download, Loader2, RefreshCw, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { GlassCard, PageHeader, Skeleton, btnGhost, btnPrimary } from "@/components/common";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { apiGet, apiUpload } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DatabaseRestoreOut, DatabaseStats } from "@/lib/types";

export default function DatabaseBackup() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastRestore, setLastRestore] = useState<DatabaseRestoreOut | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-db-stats"],
    queryFn: () => apiGet<DatabaseStats>("/admin/database/stats"),
  });

  const restore = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiUpload<DatabaseRestoreOut>("/admin/database/restore", form);
    },
    onSuccess: (res) => {
      setLastRestore(res);
      setSelectedFile(null);
      if (fileRef.current) fileRef.current.value = "";
      qc.invalidateQueries();
      toast.success(`Restore berhasil (${res.collections_restored} koleksi, ${res.documents_restored} dokumen)`);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal melakukan restore database")),
  });

  const handleRestore = () => {
    if (!selectedFile) return;
    setConfirmOpen(true);
  };

  const confirmRestore = () => {
    if (!selectedFile) return;
    setConfirmOpen(false);
    restore.mutate(selectedFile);
  };

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Backup & Restore Database"
        subtitle="Unduh salinan penuh database MongoDB (.json.gz) dan pulihkan kembali kapan saja."
        actions={
          <button type="button" onClick={() => refetch()} disabled={isFetching} className={btnGhost} data-testid="db-refresh-btn">
            <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Segarkan Statistik
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Backup Card */}
        <GlassCard className="p-5 sm:p-6" data-testid="db-backup-card">
          <p className="overline flex items-center gap-1.5">
            <Download className="size-3.5" /> Backup Penuh
          </p>
          <h2 className="mt-1 text-lg font-bold">Unduh Backup Database</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Mengekspor seluruh koleksi (pengguna, kursus, progres, tugas, nilai, sertifikat, pengaturan, integrasi, dan log) ke satu berkas terkompresi <code>.json.gz</code>.
          </p>

          <div className="mt-5">
            <a href="/api/admin/database/backup" download className={btnPrimary} data-testid="db-backup-download-btn">
              <Download className="size-4" /> Unduh Backup (.json.gz)
            </a>
          </div>

          <div className="mt-6">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ringkasan Koleksi Saat Ini</p>
            {isLoading || !data ? (
              <Skeleton className="mt-2 h-40" />
            ) : (
              <div className="mt-2 rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Database className="size-4 text-brand" /> {data.db_name}
                  </span>
                  <span className="font-mono font-semibold text-brand" data-testid="db-total-docs">
                    {data.total_documents} total dokumen
                  </span>
                </div>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {data.collections.map((c) => (
                    <li key={c.name} className="flex items-center justify-between rounded-lg bg-white/60 px-2.5 py-1.5 text-xs dark:bg-white/5">
                      <span className="font-mono">{c.name}</span>
                      <span className="font-semibold">{c.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </GlassCard>

        {/* Restore Card */}
        <GlassCard className="p-5 sm:p-6" data-testid="db-restore-card">
          <p className="overline flex items-center gap-1.5">
            <UploadCloud className="size-3.5" /> Pemulihan Data
          </p>
          <h2 className="mt-1 text-lg font-bold">Restore Database</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Unggah berkas backup <code>.json.gz</code> atau <code>.json</code> yang sebelumnya diunduh dari menu ini.
          </p>

          <div className="mt-4 flex gap-2.5 rounded-xl border border-amber-300/60 bg-gold-soft/70 p-3 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold" />
            <p>
              <strong>Perhatian:</strong> Proses restore akan mengganti isi koleksi yang ada di database saat ini dengan data dari berkas backup. Sesi login Anda saat ini tetap dipertahankan.
            </p>
          </div>

          <label
            className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-brand-soft/40 p-6 text-center transition-colors hover:border-primary/60 hover:bg-brand-soft/70"
            data-testid="db-restore-dropzone"
          >
            <UploadCloud className="size-7 text-brand" />
            <span className="text-sm font-semibold">{selectedFile ? selectedFile.name : "Pilih berkas backup (.json.gz / .json)"}</span>
            <span className="text-xs text-muted-foreground">Maksimal 50 MB</span>
            <input
              ref={fileRef}
              type="file"
              accept=".gz,.json,application/gzip,application/json"
              className="sr-only"
              data-testid="db-restore-file-input"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!selectedFile || restore.isPending}
              onClick={handleRestore}
              className={btnPrimary}
              data-testid="db-restore-submit-btn"
            >
              {restore.isPending ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />}
              Jalankan Restore
            </button>
            {selectedFile && (
              <button
                type="button"
                disabled={restore.isPending}
                onClick={() => {
                  setSelectedFile(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                className={btnGhost}
              >
                Batal
              </button>
            )}
          </div>

          {lastRestore && (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200" data-testid="db-restore-result">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-bold">Restore selesai</p>
                <p>
                  {lastRestore.collections_restored} koleksi dan {lastRestore.documents_restored} dokumen dipulihkan
                  {lastRestore.backup_created_at ? ` (backup ${lastRestore.backup_created_at})` : ""}.
                </p>
              </div>
            </div>
          )}
        </GlassCard>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent data-testid="db-restore-confirm-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Konfirmasi Restore Database</AlertDialogTitle>
            <AlertDialogDescription>
              Proses ini akan mengganti koleksi data saat ini dengan isi berkas{" "}
              <span className="font-mono font-semibold text-foreground">{selectedFile?.name}</span>. Sesi login Anda tetap dipertahankan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRestore} data-testid="db-restore-confirm-btn">
              Ya, Jalankan Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
