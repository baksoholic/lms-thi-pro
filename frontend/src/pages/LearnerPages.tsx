import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CertificateCard } from "@/components/certificates/CertificateCard";
import { EmptyState, PageHeader, Skeleton, StatusBadge, GlassCard } from "@/components/common";
import { SubmissionFileLink } from "@/components/courses/AssignmentPanel";
import { apiGet } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import type { Certificate, Submission } from "@/lib/types";

export function Certificates() {
  const { data, isLoading } = useQuery({ queryKey: ["certificates"], queryFn: () => apiGet<Certificate[]>("/certificates/me") });
  return (
    <>
      <PageHeader overline="Pencapaian" title="Sertifikat Digital" subtitle="Sertifikat terbit otomatis ketika seluruh materi, tugas, dan passing grade tes kelulusan terpenuhi." />
      {isLoading ? <Skeleton className="h-64" /> : data?.length ? (
        <div className="grid gap-6 xl:grid-cols-2" data-testid="certificate-list">{data.map((c) => <CertificateCard key={c.id} cert={c} />)}</div>
      ) : (
        <EmptyState title="Belum ada sertifikat" text="Selesaikan kursus pertama Anda untuk mendapatkan sertifikat kelulusan." testId="certificates-empty" />
      )}
    </>
  );
}

export function MyAssignments() {
  const { data, isLoading } = useQuery({ queryKey: ["my-submissions"], queryFn: () => apiGet<Submission[]>("/submissions/me") });
  return (
    <>
      <PageHeader overline="Tugas" title="Tugas Saya" subtitle="Riwayat pengumpulan tugas beserta nilai dan catatan fasilitator." />
      {isLoading ? <Skeleton className="h-64" /> : data?.length ? (
        <div className="grid gap-4" data-testid="my-submission-list">
          {data.map((s) => (
            <GlassCard key={s.id} className="p-5" data-testid={`my-submission-${s.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gold">{s.course_title}</p>
                  <Link to={`/courses/${s.course_id}?m=${s.module_id}`} className="mt-1 block font-bold hover:underline">{s.assignment_title}</Link>
                  <p className="text-xs text-muted-foreground">{s.module_title} · dikumpulkan {fmtDate(s.submitted_at, true)}</p>
                </div>
                <div className="flex items-center gap-3">
                  {s.grade !== null && <span className="text-xl font-extrabold text-brand">{s.grade}</span>}
                  <StatusBadge status={s.status} testId={`my-submission-status-${s.id}`} />
                </div>
              </div>
              <div className="mt-3"><SubmissionFileLink submission={s} /></div>
              {s.feedback && <p className="mt-3 rounded-xl bg-gold-soft/60 p-3 text-sm text-amber-950 dark:text-amber-100"><strong>Catatan:</strong> {s.feedback}</p>}
            </GlassCard>
          ))}
        </div>
      ) : (
        <EmptyState title="Belum ada tugas yang dikumpulkan" text="Buka modul kursus yang memiliki tugas untuk mulai mengumpulkan." testId="my-submissions-empty" />
      )}
    </>
  );
}
