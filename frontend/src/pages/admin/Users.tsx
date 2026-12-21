import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck, UserCheck, UserX, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, GlassCard, PageHeader, SearchBox, Skeleton, UnitChips, inputCls } from "@/components/common";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPatch } from "@/lib/api";
import { errMsg, fmtDate, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Role, User } from "@/lib/types";

const ROLE_LABEL: Record<Role, string> = {
  guru: "Guru",
  admin: "Admin / Fasilitator",
  superadmin: "Super Admin",
};

const ROLE_BADGE: Record<Role, string> = {
  guru: "bg-brand-soft text-brand",
  admin: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  superadmin: "bg-gold-soft text-amber-800 dark:text-gold",
};

export default function Users() {
  const me = useMe();
  const qc = useQueryClient();
  const [unit, setUnit] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | Role>("");
  const [q, setQ] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users", unit, roleFilter, q],
    queryFn: () => {
      const p = new URLSearchParams();
      if (unit) p.set("unit", unit);
      if (roleFilter) p.set("role", roleFilter);
      if (q) p.set("q", q);
      const qs = p.toString();
      return apiGet<User[]>(`/admin/users${qs ? `?${qs}` : ""}`);
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      apiPatch<User>(`/admin/users/${userId}/role`, { role }),
    onSuccess: (updated) => {
      toast.success(`Peran ${updated.full_name} diubah menjadi ${ROLE_LABEL[updated.role]}`);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengubah peran pengguna")),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ userId, is_active }: { userId: string; is_active: boolean }) =>
      apiPatch<User>(`/admin/users/${userId}/status`, { is_active }),
    onSuccess: (updated) => {
      toast.success(`${updated.full_name} ${updated.is_active ? "diaktifkan" : "dinonaktifkan"}`);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengubah status pengguna")),
  });

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Kelola Pengguna & Peran"
        subtitle="Ubah peran pengguna antara Guru, Admin / Fasilitator, dan Super Admin. Hanya Super Admin yang dapat mengakses menu ini dan Integrasi."
        actions={<SearchBox value={q} onChange={setQ} placeholder="Cari nama, NIP, atau email…" testId="users-search-input" />}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <UnitChips value={unit} onChange={setUnit} testPrefix="users-unit-filter" />
        <div className="flex flex-wrap gap-1.5" data-testid="users-role-filter">
          {([
            { v: "", label: "Semua Peran" },
            { v: "guru", label: "Guru" },
            { v: "admin", label: "Admin" },
            { v: "superadmin", label: "Super Admin" },
          ] as const).map((r) => (
            <button
              key={r.v || "all"}
              type="button"
              onClick={() => setRoleFilter(r.v)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                roleFilter === r.v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-white/50 hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/10",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-72" />
      ) : !data?.length ? (
        <EmptyState title="Tidak ada pengguna" text="Ubah filter pencarian atau unit untuk melihat pengguna lain." testId="users-empty" />
      ) : (
        <GlassCard className="overflow-hidden" data-testid="users-table-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <UsersIcon className="size-4 text-brand" /> {data.length} pengguna
            </span>
            <span>Admin tidak dapat membuka menu Integrasi &amp; Kelola Pengguna.</span>
          </div>
          <div className="divide-y divide-border">
            {data.map((u) => {
              const isSelf = u.id === me.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                  data-testid={`user-row-${u.employee_id}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#005929] to-[#107c41] text-xs font-bold text-white">
                      {initials(u.full_name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold">{u.full_name}</p>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", ROLE_BADGE[u.role])}>
                          {ROLE_LABEL[u.role]}
                        </span>
                        {!u.is_active && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                            Nonaktif
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            Akun Anda
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{u.employee_id}</span> · {u.unit} · {u.position} · {u.email}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Login terakhir: {u.last_login_at ? fmtDate(u.last_login_at, true) : "Belum pernah"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Peran ${u.full_name}`}
                      value={u.role}
                      disabled={isSelf || changeRole.isPending}
                      onChange={(e) => changeRole.mutate({ userId: u.id, role: e.target.value as Role })}
                      className={cn(inputCls, "w-44 py-1.5 text-xs")}
                      data-testid={`user-role-select-${u.employee_id}`}
                    >
                      <option value="guru">Guru</option>
                      <option value="admin">Admin / Fasilitator</option>
                      <option value="superadmin">Super Admin</option>
                    </select>

                    <button
                      type="button"
                      disabled={isSelf || toggleStatus.isPending}
                      onClick={() => toggleStatus.mutate({ userId: u.id, is_active: !u.is_active })}
                      title={u.is_active ? "Nonaktifkan akun" : "Aktifkan akun"}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50",
                        u.is_active
                          ? "border-border hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                          : "border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                      )}
                      data-testid={`user-status-btn-${u.employee_id}`}
                    >
                      {u.is_active ? <UserX className="size-3.5" /> : <UserCheck className="size-3.5" />}
                      {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 border-t border-border bg-white/30 px-5 py-2.5 text-[11px] text-muted-foreground dark:bg-white/5">
            {me.role === "superadmin" ? <ShieldCheck className="size-3.5 text-brand" /> : <ShieldAlert className="size-3.5" />}
            Perubahan peran berlaku langsung pada sesi pengguna terkait.
          </div>
        </GlassCard>
      )}
    </>
  );
}
