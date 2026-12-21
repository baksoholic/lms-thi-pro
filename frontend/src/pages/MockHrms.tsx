import { useSearchParams, Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ShieldCheck, UserPlus, Ban, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ThemeToggle, Skeleton } from "@/components/common";
import type { HrmsEmployee, RedirectOut } from "@/lib/types";

/** Plays the hrms.thi.web.id consent screen while HRMS_MOCK_MODE=true. */
export default function MockHrms() {
  const [params] = useSearchParams();
  const state = params.get("state") ?? "";
  const dir = useQuery({ queryKey: ["hrms-directory"], queryFn: () => apiGet<HrmsEmployee[]>("/auth/hrms/mock/directory") });
  const authorize = useMutation({
    mutationFn: (employee_id: string) => apiPost<RedirectOut>("/auth/hrms/mock/authorize", { state, employee_id }),
    onSuccess: (r) => window.location.assign(r.redirect_url),
    onError: (e) => toast.error(errMsg(e, "Gagal melakukan otorisasi")),
  });

  return (
    <div className="mesh-bg min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-slate-800 text-white dark:bg-white dark:text-slate-900">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <p className="font-bold">HRMS THI · Single Sign-On</p>
              <p className="font-mono text-xs text-muted-foreground">hrms.thi.web.id (simulasi)</p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <div className="glass-strong rounded-3xl p-6 sm:p-8 animate-rise">
          <span className="rounded-full bg-gold-soft px-3 py-1 text-xs font-bold text-amber-800 dark:text-gold">MOCK SSO — untuk uji coba</span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Pilih akun pegawai</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Aplikasi <strong>LMS THI</strong> meminta akses ke NIP, nama, email, unit, jabatan, peran, dan status aktif Anda.
            Data dikirim sebagai token JWT bertanda tangan, lalu profil dibuat/diperbarui otomatis.
          </p>
          {!state && (
            <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200" data-testid="mock-missing-state">
              Parameter state tidak ada. <Link to="/login" className="font-semibold underline">Kembali ke halaman login</Link>.
            </p>
          )}

          <div className="mt-6 grid gap-2.5" data-testid="mock-employee-list">
            {dir.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
            {dir.data?.map((e) => (
              <button
                key={e.employee_id}
                type="button"
                disabled={!state || authorize.isPending}
                onClick={() => authorize.mutate(e.employee_id)}
                data-testid={`mock-employee-${e.employee_id}`}
                className={cn(
                  "group flex items-center gap-4 rounded-2xl border border-border bg-white/50 p-3.5 text-left transition-[background-color,transform] duration-150 hover:bg-white/90 active:scale-[0.99] disabled:opacity-60 dark:bg-white/5 dark:hover:bg-white/10",
                )}
              >
                <div className={cn("grid size-11 shrink-0 place-items-center rounded-full text-sm font-bold text-white",
                  e.role === "superadmin" ? "bg-gradient-to-br from-[#d97706] to-[#f59e0b]" : "bg-gradient-to-br from-[#005929] to-[#107c41]")}>
                  {initials(e.full_name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{e.full_name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className="font-mono">{e.employee_id}</span> · {e.position} · {e.unit}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                    <span className={cn("rounded-full px-2 py-0.5", e.role === "superadmin" ? "bg-gold-soft text-amber-800 dark:text-gold" : "bg-brand-soft text-brand")}>
                      {e.role === "superadmin" ? "Super Admin" : "Guru"}
                    </span>
                    {!e.is_active && <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"><Ban className="size-3" /> Nonaktif</span>}
                    {e.is_active && !e.provisioned && <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"><UserPlus className="size-3" /> Baru — dibuat otomatis</span>}
                  </div>
                </div>
                {authorize.isPending && authorize.variables === e.employee_id
                  ? <Loader2 className="size-5 animate-spin text-brand" />
                  : <ChevronRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1" />}
              </button>
            ))}
          </div>
          <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-brand hover:underline" data-testid="mock-cancel-link">Batal</Link>
        </div>
      </div>
    </div>
  );
}
