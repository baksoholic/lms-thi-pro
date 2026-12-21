import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  CalendarDays,
  Clock,
  FileDown,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, GlassCard, PageHeader, Skeleton, UnitChips, btnGhost, btnPrimary, inputCls } from "@/components/common";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OfflineTrainingIn, OfflineTrainingOut, User } from "@/lib/types";

export default function OfflineTrainings() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [trainingDate, setTrainingDate] = useState("");
  const [instructor, setInstructor] = useState("");
  const [durationHours, setDurationHours] = useState("8");
  const [location, setLocation] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const users = useQuery({
    queryKey: ["offline-users"],
    queryFn: () => apiGet<User[]>("/admin/offline-trainings/users"),
  });
  const trainings = useQuery({
    queryKey: ["offline-trainings"],
    queryFn: () => apiGet<OfflineTrainingOut[]>("/admin/offline-trainings"),
  });

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users.data ?? []).filter((u) => {
      if (unitFilter && u.unit !== unitFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.employee_id.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users.data, unitFilter, search]);

  const toggleUser = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllVisible = () => {
    const ids = filteredUsers.map((u) => u.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const create = useMutation({
    mutationFn: (payload: OfflineTrainingIn) => apiPost<OfflineTrainingOut>("/admin/offline-trainings", payload),
    onSuccess: (created) => {
      toast.success(`${created.certificates.length} sertifikat berhasil diterbitkan untuk "${created.title}"`);
      setTitle("");
      setTrainingDate("");
      setInstructor("");
      setDurationHours("8");
      setLocation("");
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ["offline-trainings"] });
      qc.invalidateQueries({ queryKey: ["certificates"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menerbitkan sertifikat")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean; deleted_certificates: number }>(`/admin/offline-trainings/${id}`),
    onSuccess: (res) => {
      toast.success(`Pelatihan dihapus (${res.deleted_certificates} sertifikat ikut dihapus)`);
      qc.invalidateQueries({ queryKey: ["offline-trainings"] });
      qc.invalidateQueries({ queryKey: ["certificates"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menghapus data")),
  });

  const syncHrms = useMutation({
    mutationFn: (serial: string) => apiPost<{ ok: boolean; status: string; message: string }>(`/admin/certificates/${serial}/sync-hrms`),
    onSuccess: (res) => {
      if (res.ok) toast.success(res.message);
      else toast.warning(res.message);
      qc.invalidateQueries({ queryKey: ["offline-trainings"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal sinkronisasi ke HRMS")),
  });

  const hoursNum = Number(durationHours);
  const canSubmit =
    title.trim().length >= 3 &&
    trainingDate.trim().length >= 3 &&
    instructor.trim().length >= 2 &&
    Number.isFinite(hoursNum) &&
    hoursNum > 0 &&
    selectedIds.length > 0 &&
    !create.isPending;

  const allVisibleSelected =
    filteredUsers.length > 0 && filteredUsers.every((u) => selectedIds.includes(u.id));

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Pelatihan Offline & Sertifikat"
        subtitle="Input data pelatihan tatap muka, pilih peserta, lalu terbitkan sertifikat PDF otomatis lengkap dengan nomor sertifikat dan QR verifikasi."
      />

      <div className="grid gap-6 xl:grid-cols-[1.05fr_1fr]">
        {/* Form Input */}
        <GlassCard className="p-5 sm:p-6" data-testid="offline-training-form-card">
          <p className="overline flex items-center gap-1.5">
            <Award className="size-3.5" /> Terbitkan Sertifikat Baru
          </p>
          <h2 className="mt-1 text-lg font-bold">Data Pelatihan Offline</h2>

          <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
            <label className="block text-xs font-semibold sm:col-span-2">
              Judul Pelatihan
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="mis. Workshop Kurikulum Merdeka & Asesmen Autentik"
                className={cn(inputCls, "mt-1")}
                data-testid="offline-title-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Waktu Pelatihan
              <input
                value={trainingDate}
                onChange={(e) => setTrainingDate(e.target.value)}
                placeholder="mis. 20–21 Desember 2026"
                className={cn(inputCls, "mt-1")}
                data-testid="offline-date-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Jumlah Jam Pelatihan (JP)
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
                placeholder="8"
                className={cn(inputCls, "mt-1")}
                data-testid="offline-hours-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Pemateri / Narasumber
              <input
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="mis. Dr. H. Ahmad Fauzi, M.Pd."
                className={cn(inputCls, "mt-1")}
                data-testid="offline-instructor-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Lokasi (opsional)
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="mis. Aula Utama YPI THI"
                className={cn(inputCls, "mt-1")}
                data-testid="offline-location-input"
              />
            </label>
          </div>

          {/* Participant Picker */}
          <div className="mt-5 rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <Users className="size-4 text-brand" /> Pilih Peserta ({selectedIds.length} dipilih)
              </p>
              <button
                type="button"
                onClick={selectAllVisible}
                className="text-xs font-semibold text-brand hover:underline"
                data-testid="offline-select-all-btn"
              >
                {allVisibleSelected ? "Batal pilih tampil" : "Pilih semua tampil"}
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, NIP, atau email…"
                  className={cn(inputCls, "pl-9 text-xs")}
                  data-testid="offline-user-search"
                />
              </div>
              <UnitChips value={unitFilter} onChange={setUnitFilter} testPrefix="offline-unit-filter" />
            </div>

            <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1" data-testid="offline-user-list">
              {users.isLoading && <Skeleton className="h-24" />}
              {!users.isLoading && filteredUsers.length === 0 && (
                <p className="py-4 text-center text-xs text-muted-foreground">Tidak ada pengguna yang cocok.</p>
              )}
              {filteredUsers.map((u) => {
                const checked = selectedIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-xs transition-colors",
                      checked
                        ? "border-primary bg-brand-soft"
                        : "border-border bg-white/50 hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/10",
                    )}
                    data-testid={`offline-user-${u.employee_id}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(u.id)}
                      className="size-4 accent-[#005929]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{u.full_name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        <span className="font-mono">{u.employee_id}</span> · {u.unit} · {u.position}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() =>
                create.mutate({
                  title,
                  training_date: trainingDate,
                  instructor,
                  duration_hours: hoursNum,
                  location,
                  user_ids: selectedIds,
                })
              }
              className={btnPrimary}
              data-testid="offline-generate-btn"
            >
              {create.isPending ? <Loader2 className="size-4 animate-spin" /> : <UserCheck className="size-4" />}
              Generate {selectedIds.length || ""} Sertifikat PDF
            </button>
            <span className="text-xs text-muted-foreground">Nomor sertifikat &amp; QR verifikasi dibuat otomatis.</span>
          </div>
        </GlassCard>

        {/* History List */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Riwayat Sertifikat Offline</h2>
            <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand">
              {trainings.data?.length ?? 0} pelatihan
            </span>
          </div>

          {trainings.isLoading ? (
            <Skeleton className="h-64" />
          ) : trainings.data?.length ? (
            <div className="space-y-4" data-testid="offline-training-list">
              {trainings.data.map((t) => (
                <GlassCard key={t.id} className="p-5" data-testid={`offline-training-${t.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-brand">{t.title}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {t.training_date}</span>
                        <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> {t.duration_hours} JP</span>
                        <span className="inline-flex items-center gap-1"><Award className="size-3.5" /> {t.instructor}</span>
                        {t.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {t.location}</span>}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Dibuat {fmtDate(t.created_at, true)} · {t.certificates.length} peserta
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm(`Hapus pelatihan "${t.title}" beserta ${t.certificates.length} sertifikatnya?`)) {
                          remove.mutate(t.id);
                        }
                      }}
                      title="Hapus pelatihan & sertifikat"
                      className={cn(btnGhost, "shrink-0 px-2.5 py-2 text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15")}
                      data-testid={`offline-delete-${t.id}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>

                  <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-white/40 dark:bg-white/5">
                    {t.certificates.map((cert) => (
                      <li key={cert.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{cert.user_name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {cert.serial} · {cert.unit}
                            {cert.hrms_sync_status && (
                              <span
                                className={cn(
                                  "ml-2 rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold",
                                  cert.hrms_sync_status === "synced"
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                                    : cert.hrms_sync_status === "failed"
                                      ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                                      : "bg-slate-200/70 text-slate-700 dark:bg-white/10 dark:text-slate-300",
                                )}
                                title={cert.hrms_sync_error ?? ""}
                              >
                                {cert.hrms_sync_status === "synced" ? "HRMS: Tersinkron" : cert.hrms_sync_status === "failed" ? "HRMS: Gagal" : "HRMS: Belum aktif"}
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {cert.hrms_sync_status !== "synced" && (
                            <button
                              type="button"
                              disabled={syncHrms.isPending}
                              onClick={() => syncHrms.mutate(cert.serial)}
                              title="Kirim ke Riwayat Pelatihan HRMS"
                              className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 font-semibold hover:bg-white/80 dark:hover:bg-white/10"
                              data-testid={`offline-sync-${cert.serial}`}
                            >
                              <RefreshCw className={cn("size-3", syncHrms.isPending && "animate-spin")} /> Sync HRMS
                            </button>
                          )}
                          <a
                            href={`/verify/${cert.serial}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 font-semibold hover:bg-white/80 dark:hover:bg-white/10"
                            data-testid={`offline-verify-${cert.serial}`}
                          >
                            <ShieldCheck className="size-3.5 text-brand" /> QR/Verifikasi
                          </a>
                          <a
                            href={`/api/certificates/${cert.serial}/pdf`}
                            download
                            className="inline-flex items-center gap-1 rounded-lg bg-[#005929] px-2.5 py-1 font-semibold text-white hover:opacity-90"
                            data-testid={`offline-pdf-${cert.serial}`}
                          >
                            <FileDown className="size-3.5" /> PDF
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                </GlassCard>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Belum ada pelatihan offline"
              text="Isi form di sebelah kiri untuk menerbitkan sertifikat pelatihan offline pertama."
              testId="offline-training-empty"
            />
          )}
        </div>
      </div>
    </>
  );
}
