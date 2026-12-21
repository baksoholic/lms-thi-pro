import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Pencil, Eye } from "lucide-react";
import { EmptyState, GlassCard, PageHeader, Skeleton, btnGold, btnGhost } from "@/components/common";
import { apiGet } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import type { CourseSummary } from "@/lib/types";

export default function AdminCourses() {
  const { data, isLoading } = useQuery({ queryKey: ["courses", "admin-list"], queryFn: () => apiGet<CourseSummary[]>("/courses") });
  return (
    <>
      <PageHeader overline="Fasilitator" title="Kelola Kursus" subtitle="Atur kursus, modul/pertemuan, video, tugas, kuis formatif, dan tes kelulusan."
        actions={<Link to="/admin/courses/new" className={btnGold} data-testid="admin-new-course-btn"><Plus className="size-4" /> Kursus Baru</Link>} />
      {isLoading ? <Skeleton className="h-64" /> : data?.length ? (
        <div className="grid gap-3" data-testid="admin-course-list">
          {data.map((c) => (
            <GlassCard key={c.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center" data-testid={`admin-course-row-${c.id}`}>
              <img src={c.thumbnail || undefined} alt="" className="h-20 w-full rounded-xl bg-emerald-900/10 object-cover sm:w-32" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gold">{c.category}</span>
                  {c.units.map((u) => <span key={u} className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">{u}</span>)}
                  {!c.is_active && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-white">Diarsipkan</span>}
                </div>
                <p className="mt-1 font-bold">{c.title}</p>
                <p className="text-xs text-muted-foreground">{c.module_count} modul · batas {fmtDate(c.deadline)}</p>
              </div>
              <div className="flex gap-2">
                <Link to={`/courses/${c.id}`} className={btnGhost} data-testid={`admin-course-preview-${c.id}`}><Eye className="size-4" /> Pratinjau</Link>
                <Link to={`/admin/courses/${c.id}`} className={btnGhost} data-testid={`admin-course-edit-${c.id}`}><Pencil className="size-4" /> Ubah</Link>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : <EmptyState title="Belum ada kursus" testId="admin-courses-empty" />}
    </>
  );
}
