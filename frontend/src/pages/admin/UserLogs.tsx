import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, RefreshCw } from "lucide-react";
import { EmptyState, GlassCard, PageHeader, SearchBox, Skeleton, UnitChips, btnGhost } from "@/components/common";
import { apiGet } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActivityLogsPage } from "@/lib/types";

const KINDS = [
  { v: "", label: "Semua" },
  { v: "auth", label: "Login" },
  { v: "security", label: "Keamanan & Sistem" },
  { v: "module", label: "Materi / Admin" },
  { v: "submission", label: "Tugas" },
  { v: "quiz", label: "Kuis" },
  { v: "final", label: "Tes Akhir" },
  { v: "review", label: "Review" },
  { v: "certificate", label: "Sertifikat" },
] as const;

const KIND_BADGE: Record<string, string> = {
  auth: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  security: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  module: "bg-brand-soft text-brand",
  submission: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  quiz: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300",
  final: "bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300",
  review: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300",
  certificate: "bg-gold-soft text-amber-900 dark:text-gold",
};

export default function UserLogs() {
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-logs", unit, kind, q],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "200" });
      if (unit) p.set("unit", unit);
      if (kind) p.set("kind", kind);
      if (q) p.set("q", q);
      return apiGet<ActivityLogsPage>(`/admin/logs?${p.toString()}`);
    },
  });

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Log Aktivitas Pengguna"
        subtitle="Pantau riwayat login, perubahan keamanan, aktivitas pembelajaran guru, dan tindakan admin."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Cari nama, NIP, email, atau aktivitas…" testId="logs-search-input" />
            <button type="button" onClick={() => refetch()} disabled={isFetching} className={btnGhost} data-testid="logs-refresh-btn">
              <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Muat Ulang
            </button>
          </div>
        }
      />

      <div className="mb-5 space-y-3">
        <UnitChips value={unit} onChange={setUnit} testPrefix="logs-unit-filter" />
        <div className="flex flex-wrap gap-1.5" data-testid="logs-kind-filter">
          {KINDS.map((k) => (
            <button
              key={k.v || "all"}
              type="button"
              onClick={() => setKind(k.v)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                kind === k.v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-white/50 hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/10",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-80" />
      ) : !data?.items.length ? (
        <EmptyState title="Belum ada log aktivitas" text="Ubah filter pencarian atau kategori untuk melihat riwayat lain." testId="logs-empty" />
      ) : (
        <GlassCard className="overflow-hidden" data-testid="logs-table-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <History className="size-4 text-brand" /> Menampilkan {data.items.length} dari {data.total} log
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Waktu</th>
                  <th className="px-3 py-2.5 font-semibold">Pengguna</th>
                  <th className="px-3 py-2.5 font-semibold">Kategori</th>
                  <th className="px-5 py-2.5 font-semibold">Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {data.items.map((row) => (
                  <tr key={row.id} className="hover:bg-white/40 dark:hover:bg-white/5" data-testid={`log-row-${row.id}`}>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-muted-foreground">{fmtDate(row.at, true)}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{row.user_name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        <span className="font-mono">{row.employee_id}</span> · {row.unit} · {row.role}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase", KIND_BADGE[row.kind] ?? "bg-muted text-foreground")}>
                        {row.kind}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs sm:text-sm">{row.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </>
  );
}
