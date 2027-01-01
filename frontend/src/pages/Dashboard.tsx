import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, TrendingUp, Hourglass, Target, Award, CalendarClock, Activity as ActivityIcon, Users, ArrowRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { GlassCard, KpiCard, PageHeader, ProgressBar, SearchBox, Skeleton, UnitChips, EmptyState, GradBadge } from "@/components/common";
import { CourseCard } from "@/components/courses/CourseCard";
import { useMe } from "@/hooks/useMe";
import { apiGet } from "@/lib/api";
import { daysBetween, fmtDate } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { usePositions } from "@/hooks/usePositions";
import type { Activity, AdminDashboard as AdminData, Deadline, GuruDashboard as GuruData } from "@/lib/types";

function ChartTooltipStyle(dark: boolean) {
  return {
    contentStyle: { background: dark ? "rgba(8,36,21,0.92)" : "rgba(255,255,255,0.95)", border: "1px solid rgba(0,89,41,0.15)", borderRadius: 12, fontSize: 12 },
    cursor: { fill: dark ? "rgba(52,211,153,0.08)" : "rgba(0,89,41,0.06)" },
  };
}

function ActivityList({ items, testId }: { items: Activity[]; testId: string }) {
  if (!items.length) return <EmptyState title="Belum ada aktivitas" text="Aktivitas belajar akan muncul di sini." testId={`${testId}-empty`} />;
  return (
    <ol className="relative space-y-4 border-l border-border pl-5" data-testid={testId}>
      {items.map((a) => (
        <li key={a.id} className="relative">
          <span className="absolute -left-[26px] top-1 size-3 rounded-full border-2 border-white bg-gold shadow dark:border-[#06130b]" />
          <p className="text-sm leading-snug">{a.text}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{fmtDate(a.at, true)}</p>
        </li>
      ))}
    </ol>
  );
}

function DeadlineList({ items, today }: { items: Deadline[]; today: string }) {
  if (!items.length) return <EmptyState title="Tidak ada tenggat dekat" text="Semua tugas sudah terkumpul. Alhamdulillah!" testId="deadlines-empty" />;
  return (
    <ul className="space-y-2.5" data-testid="deadline-list">
      {items.map((d, i) => {
        const days = daysBetween(today, d.due_date);
        return (
          <li key={i}>
            <Link to={`/courses/${d.course_id}`} className="flex items-center gap-3 rounded-xl border border-border bg-white/40 p-3 transition-colors hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/10" data-testid={`deadline-item-${i}`}>
              <div className={`grid size-11 shrink-0 place-items-center rounded-xl text-center text-xs font-bold leading-none ${days <= 3 ? "bg-rose-500/15 text-rose-600 dark:text-rose-300" : "bg-gold-soft text-amber-800 dark:text-gold"}`}>
                {days <= 0 ? "Hari ini" : <span>{days}<br /><span className="text-[9px] font-semibold">hari</span></span>}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{d.label}</p>
                <p className="truncate text-xs text-muted-foreground">{d.course_title} · {fmtDate(d.due_date)}</p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function GuruDashboard() {
  const me = useMe();
  const { dark } = useTheme();
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["dashboard", "guru"], queryFn: () => apiGet<GuruData>("/dashboard/guru") });
  const courses = useMemo(() => (data?.courses ?? []).filter((c) => c.title.toLowerCase().includes(q.toLowerCase())), [data, q]);

  return (
    <>
      <PageHeader
        overline={`Dashboard Peserta · ${me.unit}`}
        title={`Ahlan wa sahlan, ${me.full_name.split(",")[0]}`}
        subtitle={`${me.position} · Pantau progres pelatihan, tenggat tugas, dan status kelulusan Anda.`}
        actions={<SearchBox value={q} onChange={setQ} placeholder="Cari kursus…" testId="dashboard-search-input" />}
      />
      {isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard testId="kpi-active-courses" icon={<BookOpen className="size-5" />} label="Kursus Aktif" value={data.kpis.active_courses} hint={`untuk unit ${me.unit}`} />
            <KpiCard testId="kpi-progress" tone="teal" icon={<TrendingUp className="size-5" />} label="Progres" value={`${data.kpis.avg_progress}%`} hint="rata-rata penyelesaian" />
            <KpiCard testId="kpi-pending" tone="gold" icon={<Hourglass className="size-5" />} label="Menunggu Review" value={data.kpis.pending_reviews} hint="tugas terkumpul" />
            <KpiCard testId="kpi-avg-score" tone="rose" icon={<Target className="size-5" />} label="Skor Tes" value={data.kpis.avg_test_score ?? "–"} hint="rata-rata nilai terbaik" />
            <KpiCard testId="kpi-graduation" icon={<Award className="size-5" />} label="Kelulusan" value={`${data.kpis.graduated_courses}/${data.kpis.active_courses}`} hint="kursus lulus" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <GlassCard className="p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="overline">Visualisasi</p>
                  <h2 className="text-lg font-bold">Progres per Kursus</h2>
                </div>
                <Link to="/courses" className="text-sm font-semibold text-brand hover:underline" data-testid="dashboard-all-courses-link">Semua kursus</Link>
              </div>
              <div className="h-64" data-testid="guru-progress-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={courses.map((c) => ({ name: c.title.length > 22 ? `${c.title.slice(0, 22)}…` : c.title, Progres: c.progress }))} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={dark ? "rgba(255,255,255,0.08)" : "rgba(0,89,41,0.08)"} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "currentColor" }} />
                    <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: "currentColor" }} />
                    <Tooltip {...ChartTooltipStyle(dark)} />
                    <Bar dataKey="Progres" fill={dark ? "#34d399" : "#005929"} radius={[0, 8, 8, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
            <GlassCard className="p-5 sm:p-6">
              <p className="overline flex items-center gap-1.5"><CalendarClock className="size-3.5" /> Tenggat Terdekat</p>
              <h2 className="mb-4 text-lg font-bold">Jangan sampai terlewat</h2>
              <DeadlineList items={data.deadlines} today={data.today} />
            </GlassCard>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div>
              <h2 className="mb-3 text-lg font-bold">Kursus Anda</h2>
              {courses.length ? (
                <div className="grid gap-4 sm:grid-cols-2">{courses.map((c, i) => <CourseCard key={c.id} course={c} index={i} />)}</div>
              ) : <EmptyState title="Kursus tidak ditemukan" text="Coba kata kunci lain." testId="dashboard-courses-empty" />}
            </div>
            <GlassCard className="h-fit p-5 sm:p-6">
              <p className="overline flex items-center gap-1.5"><ActivityIcon className="size-3.5" /> Aktivitas Terbaru</p>
              <h2 className="mb-4 text-lg font-bold">Jejak belajar</h2>
              <ActivityList items={data.activities} testId="guru-activity-list" />
            </GlassCard>
          </div>
        </>
      )}
    </>
  );
}

function AdminDashboard({ viewer = false }: { viewer?: boolean }) {
  const { dark } = useTheme();
  const positions = usePositions();
  const [unit, setUnit] = useState("");
  const [position, setPosition] = useState("");
  const [q, setQ] = useState("");
  const params = new URLSearchParams({
    ...(unit ? { unit } : {}),
    ...(position ? { position } : {}),
    ...(q ? { q } : {}),
  }).toString();
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "admin", unit, position, q],
    queryFn: () => apiGet<AdminData>(`/dashboard/admin${params ? `?${params}` : ""}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader overline={viewer ? "Analitik Pengurus Yayasan" : "Analitik Pelatihan"} title="Ringkasan Pelatihan Seluruh Unit" subtitle="Pantau progres, nilai, dan kelulusan pegawai (guru, TU, keuangan, bendahara, pimpinan) seluruh unit." />
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <UnitChips value={unit} onChange={setUnit} />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter jabatan"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            className="rounded-xl border border-input bg-white/60 px-3 py-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-ring dark:bg-white/5"
            data-testid="admin-position-filter"
          >
            <option value="">Semua Jabatan</option>
            {positions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <SearchBox value={q} onChange={setQ} placeholder="Cari peserta (nama / NIP / jabatan)…" testId="admin-teacher-search-input" />
        </div>
      </div>
      {isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard testId="kpi-active-courses" icon={<BookOpen className="size-5" />} label="Kursus Aktif" value={data.kpis.active_courses} hint={`${data.kpis.total_teachers} peserta terdaftar`} />
            <KpiCard testId="kpi-progress" tone="teal" icon={<TrendingUp className="size-5" />} label="Progres" value={`${data.kpis.avg_progress}%`} hint="rata-rata penyelesaian" />
            <KpiCard testId="kpi-pending" tone="gold" icon={<Hourglass className="size-5" />} label="Menunggu Review" value={data.kpis.pending_reviews} hint="tugas perlu dinilai" />
            <KpiCard testId="kpi-avg-score" tone="rose" icon={<Target className="size-5" />} label="Skor Tes" value={data.kpis.avg_test_score ?? "–"} hint="rata-rata tes kelulusan" />
            <KpiCard testId="kpi-graduation" icon={<Award className="size-5" />} label="Kelulusan" value={data.kpis.graduated} hint="sertifikat terbit" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <GlassCard className="p-5 sm:p-6">
              <p className="overline">Per Unit</p>
              <h2 className="mb-4 text-lg font-bold">Progres & Skor Rata-rata</h2>
              <div className="h-72" data-testid="admin-unit-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.units.map((u) => ({ name: u.unit, Progres: u.avg_progress, Skor: u.avg_score ?? 0 }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={dark ? "rgba(255,255,255,0.08)" : "rgba(0,89,41,0.08)"} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: "currentColor" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "currentColor" }} />
                    <Tooltip {...ChartTooltipStyle(dark)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Progres" fill={dark ? "#34d399" : "#005929"} radius={[8, 8, 0, 0]} barSize={26} />
                    <Bar dataKey="Skor" fill={dark ? "#fbbf24" : "#d97706"} radius={[8, 8, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
            <GlassCard className="p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="overline">Antrean</p>
                  <h2 className="text-lg font-bold">Tugas Menunggu Review</h2>
                </div>
                {!viewer && <Link to="/admin/review" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline" data-testid="admin-review-link">Tinjau <ArrowRight className="size-4" /></Link>}
              </div>
              {data.pending.length ? (
                <ul className="space-y-2.5" data-testid="admin-pending-list">
                  {data.pending.map((s) => (
                    <li key={s.id} className="rounded-xl border border-border bg-white/40 p-3 dark:bg-white/5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{s.user_name}</p>
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">{s.user_unit}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{s.assignment_title} · {s.course_title}</p>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="Antrean kosong" text="Semua tugas sudah ditinjau." testId="admin-pending-empty" />}
            </GlassCard>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <GlassCard className="overflow-hidden">
              <div className="flex items-center gap-2 p-5 pb-3 sm:p-6 sm:pb-3">
                <Users className="size-4 text-brand" />
                <h2 className="text-lg font-bold">Progres Peserta</h2>
                <span className="ml-auto text-xs text-muted-foreground">{data.teachers.length} peserta</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm" data-testid="admin-teacher-table">
                  <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr className="border-b border-border">
                      <th className="px-6 py-2 font-semibold">Peserta / Jabatan</th>
                      <th className="px-3 py-2 font-semibold">Unit</th>
                      <th className="px-3 py-2 font-semibold">Progres</th>
                      <th className="px-3 py-2 font-semibold">Skor</th>
                      <th className="px-3 py-2 font-semibold">Lulus</th>
                      <th className="px-6 py-2 font-semibold">Login terakhir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.teachers.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 transition-colors hover:bg-white/40 dark:hover:bg-white/5" data-testid={`teacher-row-${t.employee_id}`}>
                        <td className="px-6 py-3">
                          <p className="font-semibold">{t.full_name}</p>
                          <p className="text-xs text-muted-foreground"><span className="font-mono">{t.employee_id}</span> · {t.position}</p>
                        </td>
                        <td className="px-3 py-3"><span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">{t.unit}</span></td>
                        <td className="px-3 py-3"><div className="flex w-28 items-center gap-2"><ProgressBar value={t.avg_progress} /><span className="text-xs font-semibold">{t.avg_progress}%</span></div></td>
                        <td className="px-3 py-3 font-semibold">{t.avg_score ?? "–"}</td>
                        <td className="px-3 py-3">{t.graduated > 0 ? <GradBadge status="lulus" /> : <span className="text-xs text-muted-foreground">–</span>}</td>
                        <td className="px-6 py-3 text-xs text-muted-foreground">{fmtDate(t.last_login_at, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.teachers.length && <div className="p-6"><EmptyState title="Peserta tidak ditemukan" testId="admin-teacher-empty" /></div>}
              </div>
            </GlassCard>
            <GlassCard className="h-fit p-5 sm:p-6">
              <p className="overline flex items-center gap-1.5"><ActivityIcon className="size-3.5" /> Aktivitas Terbaru</p>
              <h2 className="mb-4 text-lg font-bold">Seluruh unit</h2>
              <ActivityList items={data.activities} testId="admin-activity-list" />
            </GlassCard>
          </div>
        </>
      )}
    </>
  );
}

export default function Dashboard() {
  const me = useMe();
  return me.role === "fasilitator" || me.role === "viewer" || me.role === "admin" || me.role === "superadmin"
    ? <AdminDashboard viewer={me.role === "viewer"} />
    : <GuruDashboard />;
}
