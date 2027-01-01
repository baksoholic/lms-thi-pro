import { useSearchParams, useParams, Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock, Lock, Timer, Trophy, ArrowLeft, BookOpenText, ClipboardCheck, ListChecks, Check, X, FileDown, FileText } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GlassCard, GradBadge, ProgressBar, Skeleton, btnPrimary, btnGold, btnGhost, EmptyState } from "@/components/common";
import { VideoPlayer } from "@/components/courses/VideoPlayer";
import { ModuleQuiz } from "@/components/courses/ModuleQuiz";
import { AssignmentPanel } from "@/components/courses/AssignmentPanel";
import { CertificateCard } from "@/components/certificates/CertificateCard";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CourseDetail } from "@/lib/types";

function Req({ ok, label, testId }: { ok: boolean; label: string; testId: string }) {
  return (
    <li className="flex items-center gap-2 text-sm" data-testid={testId}>
      <span className={cn("grid size-5 place-items-center rounded-full", ok ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-slate-300")}>
        {ok ? <Check className="size-3" /> : <X className="size-3" />}
      </span>
      <span className={ok ? "font-semibold" : "text-muted-foreground"}>{label}</span>
    </li>
  );
}

export default function CourseRoom() {
  const { courseId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const { data: course, isLoading, error } = useQuery({
    queryKey: ["course", courseId],
    queryFn: () => apiGet<CourseDetail>(`/courses/${courseId}`),
  });
  const complete = useMutation({
    mutationFn: (moduleId: string) => apiPost<CourseDetail>(`/courses/${courseId}/modules/${moduleId}/complete`),
    onSuccess: (d) => {
      qc.setQueryData(["course", courseId], d);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      toast.success("Materi ditandai selesai");
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading) return <div className="grid gap-4 lg:grid-cols-[320px_1fr]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>;
  if (error || !course) return <EmptyState title="Kursus tidak dapat dibuka" text={errMsg(error, "Kursus tidak ditemukan")} testId="course-error" />;

  const active = course.modules.find((m) => m.id === params.get("m")) ?? course.modules.find((m) => !m.completed) ?? course.modules[0];
  const attemptsLeft = course.max_attempts - course.final_attempts_used;
  const canStartFinal = course.requirements.materials_done && !course.requirements.final_passed && (attemptsLeft > 0 || !!course.active_attempt) && course.final_question_count > 0;

  return (
    <>
      <Link to="/courses" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline" data-testid="course-back-link"><ArrowLeft className="size-4" /> Kembali ke kursus</Link>

      <GlassCard className="relative mb-6 overflow-hidden p-5 sm:p-7 animate-rise">
        <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-amber-400/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-gold">{course.category}</span>
              {course.units.map((u) => <span key={u} className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">{u}</span>)}
              <GradBadge status={course.graduation_status} testId="course-graduation-status" />
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl" data-testid="course-title">{course.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{course.description}</p>
          </div>
          <div className="w-full max-w-xs">
            <div className="mb-1.5 flex justify-between text-xs font-semibold"><span>Progres materi</span><span data-testid="course-progress-value">{course.progress}%</span></div>
            <ProgressBar value={course.progress} testId="course-progress-bar" />
            <p className="mt-1.5 text-xs text-muted-foreground">{course.completed_modules} dari {course.module_count} modul selesai</p>
          </div>
        </div>
      </GlassCard>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <GlassCard className="p-4">
            <p className="overline mb-3 px-1">Modul / Pertemuan</p>
            <ul className="space-y-1.5" data-testid="module-list">
              {course.modules.map((m, i) => {
                const isActive = active?.id === m.id;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setParams({ m: m.id })}
                      data-testid={`module-item-${i}`}
                      className={cn("relative flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150",
                        isActive ? "text-primary-foreground shadow-md" : "hover:bg-white/60 dark:hover:bg-white/10")}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="course-module-active"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-xl bg-primary"
                        />
                      )}
                      {m.completed ? <CheckCircle2 className={cn("mt-0.5 size-4.5 shrink-0", isActive ? "text-amber-300" : "text-emerald-600 dark:text-emerald-400")} data-testid={`module-item-${i}-done`} />
                        : <Circle className="mt-0.5 size-4.5 shrink-0 opacity-50" />}
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-snug">{m.title}</span>
                        <span className={cn("mt-0.5 flex items-center gap-2 text-[11px]", isActive ? "text-primary-foreground/80" : "text-muted-foreground")}>
                          <Clock className="size-3" /> {m.duration_minutes} mnt
                          {m.quiz.length > 0 && <span>· Kuis</span>}
                          {m.assignment && <span>· Tugas</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </GlassCard>

          <GlassCard className="p-5" data-testid="final-test-card">
            <p className="overline flex items-center gap-1.5"><Trophy className="size-3.5" /> Tes Kelulusan</p>
            <ul className="mt-3 space-y-2">
              <Req ok={course.requirements.materials_done} label="Seluruh materi selesai" testId="req-materials" />
              <Req ok={course.requirements.assignments_done} label="Seluruh tugas dinilai Selesai" testId="req-assignments" />
              <Req ok={course.requirements.final_passed} label={`Nilai tes ≥ ${course.passing_grade}`} testId="req-final" />
            </ul>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-white/50 p-2 dark:bg-white/5"><p className="font-bold">{course.final_question_count}</p><p className="text-muted-foreground">soal</p></div>
              <div className="rounded-xl bg-white/50 p-2 dark:bg-white/5"><p className="font-bold">{course.final_duration_minutes}′</p><p className="text-muted-foreground">waktu</p></div>
              <div className="rounded-xl bg-white/50 p-2 dark:bg-white/5"><p className="font-bold" data-testid="final-attempts-left">{Math.max(attemptsLeft, 0)}/{course.max_attempts}</p><p className="text-muted-foreground">sisa</p></div>
            </div>
            {course.best_final_score !== null && <p className="mt-3 text-sm">Nilai terbaik: <strong className="text-brand" data-testid="final-best-score">{course.best_final_score}</strong></p>}
            {course.requirements.final_passed ? (
              <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">Tes kelulusan telah lulus ✓</p>
            ) : canStartFinal ? (
              <Link to={`/courses/${course.id}/final`} className={cn(btnGold, "mt-4 w-full")} data-testid="final-start-link">
                <Timer className="size-4" /> {course.active_attempt ? "Lanjutkan Tes" : "Mulai Tes Kelulusan"}
              </Link>
            ) : (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-white/50 p-3 text-xs text-muted-foreground dark:bg-white/5" data-testid="final-locked">
                <Lock className="size-3.5" /> {attemptsLeft <= 0 ? "Batas percobaan habis. Hubungi fasilitator." : "Selesaikan seluruh materi untuk membuka tes."}
              </p>
            )}
          </GlassCard>
        </div>

        <div className="min-w-0 space-y-6">
          {course.certificate && <CertificateCard cert={course.certificate} />}
          {active ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={active.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <GlassCard className="p-4 sm:p-6">
              <VideoPlayer url={active.video_url} title={active.title} />
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold tracking-tight" data-testid="active-module-title">{active.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{active.description}</p>
                </div>
                {active.completed ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" data-testid="module-completed-badge">
                    <CheckCircle2 className="size-4" /> Materi selesai
                  </span>
                ) : (
                  <button type="button" className={cn(btnPrimary, "shrink-0")} disabled={complete.isPending} onClick={() => complete.mutate(active.id)} data-testid="module-complete-btn">
                    <Check className="size-4" /> Tandai Selesai
                  </button>
                )}
              </div>

              <Tabs defaultValue="materi" className="mt-6">
                <TabsList className="glass h-auto flex-wrap rounded-xl p-1">
                  <TabsTrigger value="materi" data-testid="tab-materi" className="gap-1.5 rounded-lg px-3 py-1.5"><BookOpenText className="size-4" /> Materi</TabsTrigger>
                  {active.quiz.length > 0 && <TabsTrigger value="kuis" data-testid="tab-kuis" className="gap-1.5 rounded-lg px-3 py-1.5"><ListChecks className="size-4" /> Kuis</TabsTrigger>}
                  {active.assignment && <TabsTrigger value="tugas" data-testid="tab-tugas" className="gap-1.5 rounded-lg px-3 py-1.5"><ClipboardCheck className="size-4" /> Tugas</TabsTrigger>}
                </TabsList>
                <TabsContent value="materi" className="mt-4 space-y-5">
                  <div className="whitespace-pre-line text-[15px] leading-relaxed" data-testid="module-content">{active.content || "Belum ada materi tertulis."}</div>
                  {(active.materials?.length ?? 0) > 0 && (
                    <div className="rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5" data-testid="module-materials">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Berkas Modul &amp; Bahan Ajar</p>
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {active.materials!.map((mat) => (
                          <li key={mat.id}>
                            <a
                              href={`/api/courses/${course.id}/modules/${active.id}/materials/${mat.id}`}
                              download
                              data-testid={`module-material-download-${mat.id}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white/70 px-3.5 py-2.5 text-sm font-semibold transition-colors hover:bg-white dark:bg-white/5 dark:hover:bg-white/10"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <FileText className="size-4 shrink-0 text-brand" />
                                <span className="truncate">{mat.filename}</span>
                              </span>
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#005929] px-2.5 py-1 text-xs font-semibold text-white">
                                <FileDown className="size-3.5" /> Unduh
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </TabsContent>
                {active.quiz.length > 0 && <TabsContent value="kuis" className="mt-4"><ModuleQuiz courseId={course.id} module={active} /></TabsContent>}
                {active.assignment && (
                  <TabsContent value="tugas" className="mt-4">
                    <AssignmentPanel courseId={course.id} moduleId={active.id} assignment={active.assignment} submission={active.submission} />
                  </TabsContent>
                )}
              </Tabs>
              <div className="mt-6 flex justify-between gap-3 border-t border-border pt-4">
                {(() => {
                  const idx = course.modules.findIndex((m) => m.id === active.id);
                  const prev = course.modules[idx - 1];
                  const next = course.modules[idx + 1];
                  return (
                    <>
                      <button type="button" className={btnGhost} disabled={!prev} onClick={() => prev && setParams({ m: prev.id })} data-testid="module-prev-btn">Sebelumnya</button>
                      <button type="button" className={btnGhost} disabled={!next} onClick={() => next && setParams({ m: next.id })} data-testid="module-next-btn">Berikutnya</button>
                    </>
                  );
                })()}
              </div>
            </GlassCard>
              </motion.div>
            </AnimatePresence>
          ) : <EmptyState title="Kursus belum memiliki modul" testId="course-no-modules" />}
        </div>
      </div>
    </>
  );
}
