import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, GlassCard, PageHeader, Skeleton, btnGhost, btnPrimary, inputCls } from "@/components/common";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { UnitIn, UnitItem } from "@/lib/types";

const EMPTY: UnitIn = { code: "", name: "", is_active: true, order: 10 };

export default function MasterUnits() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<UnitItem | null>(null);
  const [form, setForm] = useState<UnitIn>(EMPTY);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-units"],
    queryFn: () => apiGet<UnitItem[]>("/admin/units"),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-units"] });
    qc.invalidateQueries({ queryKey: ["units"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const save = useMutation({
    mutationFn: () =>
      editing
        ? apiPut<UnitItem>(`/admin/units/${editing.id}`, form)
        : apiPost<UnitItem>("/admin/units", form),
    onSuccess: (u) => {
      toast.success(editing ? `Unit ${u.code} diperbarui` : `Unit ${u.code} ditambahkan`);
      setEditing(null);
      setForm(EMPTY);
      invalidate();
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan unit")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean }>(`/admin/units/${id}`),
    onSuccess: () => {
      toast.success("Unit dihapus");
      invalidate();
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menghapus unit")),
  });

  const startEdit = (u: UnitItem) => {
    setEditing(u);
    setForm({ code: u.code, name: u.name, is_active: u.is_active, order: u.order });
  };

  const cancelEdit = () => {
    setEditing(null);
    setForm(EMPTY);
  };

  const valid = form.code.trim().length >= 2 && form.name.trim().length >= 2 && !save.isPending;

  return (
    <>
      <PageHeader
        overline="Super Admin"
        title="Master Unit"
        subtitle="Kelola daftar unit sekolah / yayasan (TKIT, SDIT, SMPIT, SMAIT, atau unit baru). Perubahan kode unit otomatis menyinkronkan data pengguna dan kursus."
      />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <GlassCard className="h-fit p-5 sm:p-6" data-testid="unit-form-card">
          <p className="overline flex items-center gap-1.5">
            <Building2 className="size-3.5" /> {editing ? "Edit Unit" : "Tambah Unit Baru"}
          </p>
          <h2 className="mt-1 text-lg font-bold">{editing ? `Ubah ${editing.code}` : "Unit Baru"}</h2>

          <form
            className="mt-4 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <label className="block text-xs font-semibold">
              Kode Unit (huruf kapital/angka, tanpa spasi)
              <input
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/\s+/g, "") }))}
                placeholder="mis. KBIT atau YAYASAN"
                className={cn(inputCls, "mt-1 font-mono uppercase")}
                data-testid="unit-code-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Nama Unit
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="mis. SDIT Tunas Harapan Ilahi"
                className={cn(inputCls, "mt-1")}
                data-testid="unit-name-input"
              />
            </label>
            <label className="block text-xs font-semibold">
              Urutan Tampil
              <input
                type="number"
                value={form.order}
                onChange={(e) => setForm((f) => ({ ...f, order: Number(e.target.value) || 0 }))}
                className={cn(inputCls, "mt-1")}
                data-testid="unit-order-input"
              />
            </label>
            <label className="flex items-center gap-2 pt-1 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                className="size-4 accent-[#005929]"
                data-testid="unit-active-checkbox"
              />
              Unit aktif (tampil di filter &amp; pilihan kursus)
            </label>

            <div className="flex flex-wrap gap-2 pt-2">
              <button type="submit" disabled={!valid} className={btnPrimary} data-testid="unit-save-btn">
                {save.isPending ? <Loader2 className="size-4 animate-spin" /> : editing ? <Check className="size-4" /> : <Plus className="size-4" />}
                {editing ? "Simpan Perubahan" : "Tambah Unit"}
              </button>
              {editing && (
                <button type="button" onClick={cancelEdit} className={btnGhost} data-testid="unit-cancel-btn">
                  <X className="size-4" /> Batal
                </button>
              )}
            </div>
          </form>
        </GlassCard>

        <div>
          {isLoading ? (
            <Skeleton className="h-64" />
          ) : !data?.length ? (
            <EmptyState title="Belum ada master unit" testId="units-empty" />
          ) : (
            <GlassCard className="overflow-hidden" data-testid="units-table-card">
              <div className="border-b border-border px-5 py-3 text-xs font-semibold text-muted-foreground">
                {data.length} unit terdaftar
              </div>
              <div className="divide-y divide-border">
                {data.map((u) => (
                  <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5" data-testid={`unit-row-${u.code}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-bold text-brand">{u.code}</span>
                        <span className="font-semibold">{u.name}</span>
                        {!u.is_active && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-white/10 dark:text-slate-300">
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">Urutan: {u.order}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(u)}
                        className={cn(btnGhost, "px-2.5 py-1.5 text-xs")}
                        data-testid={`unit-edit-${u.code}`}
                      >
                        <Pencil className="size-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={remove.isPending}
                        onClick={() => {
                          if (window.confirm(`Hapus unit "${u.code}"?`)) remove.mutate(u.id);
                        }}
                        className={cn(btnGhost, "px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15")}
                        data-testid={`unit-delete-${u.code}`}
                      >
                        <Trash2 className="size-3.5" /> Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      </div>
    </>
  );
}
