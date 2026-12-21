import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Inbox } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, GlassCard, PageHeader, SearchBox, Skeleton, StatusBadge, UnitChips, btnPrimary, btnGhost, inputCls } from "@/components/common";
import { SubmissionFileLink } from "@/components/courses/AssignmentPanel";
import { apiGet, apiPatch } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Submission, SubmissionStatus } from "@/lib/types";

const TABS: { v: SubmissionStatus | ""; label: string }[] = [
  { v: "menunggu_review", label: "Menunggu Review" },
  { v: "perlu_revisi", label: "Perlu Revisi" },
  { v: "selesai", label: "Selesai" },
  { v: "", label: "Semua" },
];

function ReviewDialog({ sub, onClose }: { sub: Submission; onClose: () => void }) {
  const qc = useQueryClient();
  const [grade, setGrade] = useState(sub.grade?.toString() ?? "");
  const [feedback, setFeedback] = useState(sub.feedback);
  const review = useMutation({
    mutationFn: (status: "perlu_revisi" | "selesai") =>
      apiPatch<Submission>(`/admin/submissions/${sub.id}/review`, { status, grade: grade === "" ? null : Number(grade), feedback }),
    onSuccess: (s) => {
      toast.success(`Tugas ${s.user_name} ditandai ${s.status === "selesai" ? "Selesai" : "Perlu Revisi"}`);
      qc.invalidateQueries({ queryKey: ["admin-submissions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan review")),
  });
  const gradeNum = Number(grade);
  const gradeValid = grade === "" || (Number.isInteger(gradeNum) && gradeNum >= 0 && gradeNum <= 100);

  return (
    <DialogContent className="glass-strong max-w-lg" data-testid="review-dialog">
      <DialogHeader>
        <DialogTitle>Tinjau Tugas</DialogTitle>
        <DialogDescription>{sub.user_name} · {sub.user_unit} — {sub.assignment_title}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-white/40 p-3 text-sm dark:bg-white/5">
          <p className="text-xs text-muted-foreground">{sub.course_title} · {sub.module_title}</p>
          <div className="mt-2"><SubmissionFileLink submission={sub} /></div>
          {sub.note && <p className="mt-2 text-xs"><strong>Catatan guru:</strong> {sub.note}</p>}
        </div>
        <label className="block text-sm font-semibold">Nilai (0–100)
          <input type="number" min={0} max={100} value={grade} onChange={(e) => setGrade(e.target.value)} className={cn(inputCls, "mt-1.5")} data-testid="review-grade-input" />
        </label>
        {!gradeValid && <p className="text-xs text-rose-600">Nilai harus bilangan bulat 0–100.</p>}
        <label className="block text-sm font-semibold">Catatan umpan balik
          <textarea rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} className={cn(inputCls, "mt-1.5")} placeholder="Apresiasi dan saran perbaikan…" data-testid="review-feedback-input" />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btnGhost} disabled={review.isPending || !gradeValid} onClick={() => review.mutate("perlu_revisi")} data-testid="review-revise-btn">Perlu Revisi</button>
          <button type="button" className={btnPrimary} disabled={review.isPending || !gradeValid || grade === ""} onClick={() => review.mutate("selesai")} data-testid="review-approve-btn">
            {review.isPending && <Loader2 className="size-4 animate-spin" />} Tandai Selesai
          </button>
        </div>
      </div>
    </DialogContent>
  );
}

export default function ReviewQueue() {
  const [status, setStatus] = useState<SubmissionStatus | "">("menunggu_review");
  const [unit, setUnit] = useState("");
  const [q, setQ] = useState("");
  const [active, setActive] = useState<Submission | null>(null);
  const params = new URLSearchParams({ ...(status ? { status } : {}), ...(unit ? { unit } : {}), ...(q ? { q } : {}) }).toString();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-submissions", status, unit, q],
    queryFn: () => apiGet<Submission[]>(`/admin/submissions?${params}`),
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader overline="Fasilitator" title="Review Tugas Guru" subtitle="Beri nilai dan catatan umpan balik. Tugas berstatus Selesai menjadi syarat kelulusan."
        actions={<SearchBox value={q} onChange={setQ} placeholder="Cari guru / kursus…" testId="review-search-input" />} />
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="glass inline-flex w-fit flex-wrap gap-1 rounded-xl p-1">
          {TABS.map((t) => (
            <button key={t.v || "all"} type="button" onClick={() => setStatus(t.v)} data-testid={`review-tab-${t.v || "semua"}`}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors", status === t.v ? "bg-primary text-primary-foreground shadow" : "hover:bg-white/60 dark:hover:bg-white/10")}>
              {t.label}
            </button>
          ))}
        </div>
        <UnitChips value={unit} onChange={setUnit} testPrefix="review-unit-filter" />
      </div>
      {isLoading ? <Skeleton className="h-64" /> : data?.length ? (
        <div className="grid gap-3" data-testid="review-list">
          {data.map((s) => (
            <GlassCard key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center" data-testid={`review-item-${s.id}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{s.user_name}</p>
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">{s.user_unit}</span>
                  <StatusBadge status={s.status} />
                </div>
                <p className="truncate text-sm">{s.assignment_title}</p>
                <p className="truncate text-xs text-muted-foreground">{s.course_title} · {fmtDate(s.submitted_at, true)}</p>
              </div>
              <div className="flex items-center gap-3">
                {s.grade !== null && <span className="text-lg font-extrabold text-brand">{s.grade}</span>}
                <button type="button" className={btnPrimary} onClick={() => setActive(s)} data-testid={`review-open-btn-${s.id}`}>Tinjau</button>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <GlassCard className="p-8"><EmptyState title="Tidak ada tugas pada filter ini" text="Antrean bersih." testId="review-empty" /><Inbox className="mt-3 size-6 text-muted-foreground" /></GlassCard>
      )}
      <Dialog open={!!active} onOpenChange={(o) => !o && setActive(null)}>
        {active && <ReviewDialog key={active.id} sub={active} onClose={() => setActive(null)} />}
      </Dialog>
    </>
  );
}
