import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, GlassCard, PageHeader, Skeleton, btnPrimary } from "@/components/common";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import type { UnitItem } from "@/lib/types";

interface UnitSyncResponse {
  ok: boolean;
  mode: "hrms" | "local";
  message: string;
  units: UnitItem[];
}

export default function MasterUnits() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-units"],
    queryFn: () => apiGet<UnitItem[]>("/admin/units"),
  });

  const sync = useMutation({
    mutationFn: () => apiPost<UnitSyncResponse>("/admin/units/sync-hrms"),
    onSuccess: (res) => {
      toast.success(res.message);
      qc.setQueryData(["admin-units"], res.units);
      qc.invalidateQueries({ queryKey: ["units"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyinkronkan unit dari HRMS")),
  });

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Master Unit (HRMS)"
        subtitle="Daftar unit disinkronkan otomatis dari data pegawai HRMS THI. Tidak perlu menambah unit baru secara manual di LMS."
        actions={
          <button
            type="button"
            className={btnPrimary}
            disabled={sync.isPending}
            onClick={() => sync.mutate()}
            data-testid="units-sync-hrms-btn"
          >
            {sync.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Sinkronkan dari HRMS
          </button>
        }
      />

      <GlassCard className="mb-5 flex flex-wrap items-center gap-3 p-4 text-xs text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-brand" />
        <span>
          Setiap kali pegawai ditarik melalui <strong>Tarik dari HRMS</strong> atau login SSO HRMS, unit mereka (misalnya{" "}
          <span className="font-mono font-semibold text-foreground">SDIT MOTHI</span>,{" "}
          <span className="font-mono font-semibold text-foreground">TKIT</span>,{" "}
          <span className="font-mono font-semibold text-foreground">SDIT</span>,{" "}
          <span className="font-mono font-semibold text-foreground">SMPIT</span>,{" "}
          <span className="font-mono font-semibold text-foreground">SMAIT</span>) otomatis tercatat di sini.
        </span>
      </GlassCard>

      {isLoading ? (
        <Skeleton className="h-72" />
      ) : !data?.length ? (
        <EmptyState
          title="Belum ada data unit"
          text="Klik Sinkronkan dari HRMS untuk menarik daftar unit dari server HRMS THI."
          testId="units-empty"
        />
      ) : (
        <GlassCard className="overflow-hidden" data-testid="unit-list-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Building2 className="size-4 text-brand" /> {data.length} unit terdaftar
            </span>
            <span>Sumber utama: HRMS THI</span>
          </div>
          <div className="divide-y divide-border">
            {data.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                data-testid={`unit-row-${u.code}`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-bold text-brand">
                      {u.code}
                    </span>
                    <span className="text-sm font-bold">{u.name}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Aktif
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sumber: {u.source === "hrms" ? "HRMS THI" : u.source === "users" ? "Data Pengguna LMS" : "LMS THI"}
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white/50 px-3 py-1 text-xs font-semibold dark:bg-white/5">
                  <Users className="size-3.5 text-brand" />
                  <span>{u.user_count ?? 0} pengguna</span>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </>
  );
}
