import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, RefreshCw, ShieldAlert, ShieldCheck, UserCheck, UserPlus, UserX, Users as UsersIcon, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, GlassCard, PageHeader, SearchBox, Skeleton, UnitChips, btnGhost, btnPrimary, inputCls } from "@/components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMe } from "@/hooks/useMe";
import { useUnitCodes } from "@/hooks/useUnits";
import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg, fmtDate, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { HrmsSyncOut, Role, Unit, User, UserCreateIn, UserUpdateIn } from "@/lib/types";

const ROLE_LABEL: Record<Role, string> = {
  guru: "Pegawai / Peserta",
  fasilitator: "Fasilitator",
  viewer: "Pengurus Yayasan",
  admin: "Admin",
  superadmin: "Super Admin",
};

const ROLE_BADGE: Record<Role, string> = {
  guru: "bg-brand-soft text-brand",
  fasilitator: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  viewer: "bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300",
  admin: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  superadmin: "bg-gold-soft text-amber-800 dark:text-gold",
};

const EMPTY_FORM: UserCreateIn = {
  employee_id: "",
  full_name: "",
  email: "",
  unit: "SDIT",
  position: "Pengurus Yayasan",
  role: "viewer",
  password: "",
  is_active: true,
};

export default function Users() {
  const me = useMe();
  const unitCodes = useUnitCodes();
  const qc = useQueryClient();
  const [unit, setUnit] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | Role>("");
  const [q, setQ] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<UserCreateIn>(EMPTY_FORM);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<UserUpdateIn>({
    employee_id: "",
    full_name: "",
    email: "",
    unit: "",
    position: "",
  });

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

  const createUser = useMutation({
    mutationFn: () => apiPost<User>("/admin/users", form),
    onSuccess: (created) => {
      toast.success(`${created.full_name} (${ROLE_LABEL[created.role]}) berhasil ditambahkan`);
      setForm(EMPTY_FORM);
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menambahkan pengguna")),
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

  const updateUser = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error("No user selected");
      return apiPut<User>(`/admin/users/${editingUser.id}`, editForm);
    },
    onSuccess: (updated) => {
      toast.success(`Profil ${updated.full_name} (${updated.unit}) diperbarui`);
      setEditingUser(null);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal memperbarui profil pengguna")),
  });

  const syncHrms = useMutation({
    mutationFn: () => apiPost<HrmsSyncOut>("/admin/users/sync-hrms"),
    onSuccess: (res) => {
      toast.success(res.message);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menarik data pegawai dari HRMS")),
  });

  const openEdit = (u: User) => {
    setEditingUser(u);
    setEditForm({
      employee_id: u.employee_id,
      full_name: u.full_name,
      email: u.email,
      unit: u.unit,
      position: u.position,
    });
  };

  const canCreate =
    form.employee_id.trim().length >= 2 &&
    form.full_name.trim().length >= 2 &&
    form.email.includes("@") &&
    form.position.trim().length >= 2 &&
    (form.password === "" || form.password.length >= 8) &&
    !createUser.isPending;

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Kelola Pengguna & Peran"
        subtitle="Tambah pengurus yayasan (viewer) atau ubah peran pengguna antara Guru, Pengurus Yayasan, Admin, dan Super Admin."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Cari nama, NIP, atau email…" testId="users-search-input" />
            <button
              type="button"
              onClick={() => syncHrms.mutate()}
              disabled={syncHrms.isPending}
              className={btnGhost}
              data-testid="users-sync-hrms-btn"
            >
              {syncHrms.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Tarik dari HRMS
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className={showCreate ? btnGhost : btnPrimary}
              data-testid="users-add-toggle-btn"
            >
              {showCreate ? <X className="size-4" /> : <Plus className="size-4" />}
              {showCreate ? "Tutup" : "Tambah Pengguna"}
            </button>
          </div>
        }
      />

      {showCreate && (
        <GlassCard className="mb-6 p-5 sm:p-6 animate-rise" data-testid="users-create-card">
          <p className="overline flex items-center gap-1.5"><UserPlus className="size-3.5" /> Pengguna Baru</p>
          <h2 className="mt-1 text-lg font-bold">Tambah Pengurus Yayasan / Pengguna Manual</h2>
          <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-semibold">
              Nama Lengkap
              <input
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="mis. H. Abdullah, M.Pd."
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-name"
              />
            </label>
            <label className="block text-xs font-semibold">
              NIP / ID Pegawai
              <input
                value={form.employee_id}
                onChange={(e) => setForm((f) => ({ ...f, employee_id: e.target.value }))}
                placeholder="mis. THI-YYS-001"
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-empid"
              />
            </label>
            <label className="block text-xs font-semibold">
              Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="pengurus@thi.sch.id"
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-email"
              />
            </label>
            <label className="block text-xs font-semibold">
              Jabatan
              <input
                value={form.position}
                onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                placeholder="Pengurus Yayasan"
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-position"
              />
            </label>
            <label className="block text-xs font-semibold">
              Unit
              <select
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value as Unit }))}
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-unit"
              >
                {unitCodes.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Peran (Role)
              <select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as Role }))}
                className={cn(inputCls, "mt-1")}
                data-testid="create-user-role"
              >
                <option value="viewer">Pengurus Yayasan (Viewer)</option>
                <option value="fasilitator">Fasilitator</option>
                <option value="guru">Pegawai / Peserta (Guru &amp; Staff)</option>
                <option value="admin">Admin</option>
                <option value="superadmin">Super Admin</option>
              </select>
            </label>
            <label className="block text-xs font-semibold sm:col-span-2 lg:col-span-3">
              Kata Sandi Awal (opsional, min. 8 karakter — kosongkan bila login via SSO HRMS / Google)
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Minimal 8 karakter"
                className={cn(inputCls, "mt-1 max-w-md")}
                data-testid="create-user-password"
              />
            </label>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              disabled={!canCreate}
              onClick={() => createUser.mutate()}
              className={btnPrimary}
              data-testid="create-user-submit-btn"
            >
              {createUser.isPending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
              Simpan Pengguna
            </button>
          </div>
        </GlassCard>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <UnitChips value={unit} onChange={setUnit} testPrefix="users-unit-filter" />
        <div className="flex flex-wrap gap-1.5" data-testid="users-role-filter">
          {([
            { v: "", label: "Semua Peran" },
            { v: "guru", label: "Pegawai / Peserta" },
            { v: "fasilitator", label: "Fasilitator" },
            { v: "viewer", label: "Pengurus Yayasan" },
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
            <span>Pengurus Yayasan (Viewer) hanya melihat analitik &amp; katalog kursus (read-only).</span>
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
                        {u.google_email && <> · Google: <span className="font-mono">{u.google_email}</span></>}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      title="Ubah unit, jabatan, atau profil"
                      className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/80 dark:hover:bg-white/10"
                      data-testid={`user-edit-btn-${u.employee_id}`}
                    >
                      <Pencil className="size-3.5" /> Edit
                    </button>

                    <select
                      aria-label={`Peran ${u.full_name}`}
                      value={u.role}
                      disabled={isSelf || changeRole.isPending}
                      onChange={(e) => changeRole.mutate({ userId: u.id, role: e.target.value as Role })}
                      className={cn(inputCls, "w-48 py-1.5 text-xs")}
                      data-testid={`user-role-select-${u.employee_id}`}
                    >
                      <option value="guru">Pegawai / Peserta</option>
                      <option value="fasilitator">Fasilitator</option>
                      <option value="viewer">Pengurus Yayasan (Viewer)</option>
                      <option value="admin">Admin</option>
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

      <Dialog open={!!editingUser} onOpenChange={(open) => { if (!open) setEditingUser(null); }}>
        <DialogContent className="glass-strong sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Profil &amp; Unit Pengguna</DialogTitle>
          </DialogHeader>
          <form
            className="mt-2 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              updateUser.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">NIP / ID Pegawai
                <input
                  required
                  value={editForm.employee_id}
                  onChange={(e) => setEditForm((f) => ({ ...f, employee_id: e.target.value }))}
                  className={cn(inputCls, "mt-1")}
                  data-testid="edit-user-empid-input"
                />
              </label>
              <label className="block text-xs font-semibold">Unit Sekolah / Lembaga
                <input
                  required
                  list="edit-unit-options"
                  value={editForm.unit}
                  onChange={(e) => setEditForm((f) => ({ ...f, unit: e.target.value.toUpperCase() }))}
                  placeholder="Mis. SDIT MOTHI"
                  className={cn(inputCls, "mt-1")}
                  data-testid="edit-user-unit-input"
                />
                <datalist id="edit-unit-options">
                  {unitCodes.map((u) => <option key={u} value={u} />)}
                </datalist>
              </label>
            </div>
            <label className="block text-xs font-semibold">Nama Lengkap
              <input
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                className={cn(inputCls, "mt-1")}
                data-testid="edit-user-name-input"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">Email
                <input
                  required
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  className={cn(inputCls, "mt-1")}
                  data-testid="edit-user-email-input"
                />
              </label>
              <label className="block text-xs font-semibold">Jabatan
                <input
                  required
                  value={editForm.position}
                  onChange={(e) => setEditForm((f) => ({ ...f, position: e.target.value }))}
                  className={cn(inputCls, "mt-1")}
                  data-testid="edit-user-position-input"
                />
              </label>
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setEditingUser(null)}>Batal</button>
              <button type="submit" className={btnPrimary} disabled={updateUser.isPending} data-testid="edit-user-save-btn">
                {updateUser.isPending && <Loader2 className="size-4 animate-spin" />}
                Simpan Perubahan
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
