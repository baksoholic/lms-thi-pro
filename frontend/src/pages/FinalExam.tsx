import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Timer, AlertTriangle, Trophy, RotateCcw, ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { GlassCard, Skeleton, btnGold, btnGhost, btnPrimary, EmptyState } from "@/components/common";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { CertificateCard } from "@/components/certificates/CertificateCard";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CourseDetail, FinalResult, FinalStart } from "@/lib/types";

function useCountdown(expiresAt: string | null, onZero: () => void) {
  const [left, setLeft] = useState<number | null>(null);
  const fired = useRef(false);
  useEffect(() => {
    if (!expiresAt) return;
    fired.current = false;
    const tick = () => {
      const s = Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !fired.current) {
        fired.current = true;
        onZero();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt, onZero]);
  return left;
}

export default function FinalExam() {
  const { courseId = "" } = useParams();
  const qc = useQueryClient();
  const course = useQuery({ queryKey: ["course", courseId], queryFn: () => apiGet<CourseDetail>(`/courses/${courseId}`) });
  const [attempt, setAttempt] = useState<FinalStart | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<FinalResult | null>(null);
  const storageKey = attempt ? `final-${attempt.attempt_id}` : "";

  const start = useMutation({
    mutationFn: () => apiPost<FinalStart>(`/courses/${courseId}/final/start`),
    onSuccess: (a) => {
      setAttempt(a);
      setAnswers(JSON.parse(sessionStorage.getItem(`final-${a.attempt_id}`) ?? "{}") as Record<string, string>);
    },
    onError: (e) => toast.error(errMsg(e, "Tes tidak dapat dimulai")),
  });
  const submit = useMutation({
    mutationFn: (payload: Record<string, string>) => apiPost<FinalResult>(`/courses/${courseId}/final/${attempt?.attempt_id}/submit`, { answers: payload }),
    onSuccess: (r) => {
      setResult(r);
      sessionStorage.removeItem(storageKey);
      qc.invalidateQueries({ queryKey: ["course", courseId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["certificates"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengirim jawaban")),
  });

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const { mutate: submitMutate, isPending: submitting } = submit;
  const autoSubmit = useCallback(() => {
    toast.warning("Waktu habis — jawaban dikirim otomatis");
    submitMutate(answersRef.current);
  }, [submitMutate]);
  const left = useCountdown(attempt && !result ? attempt.expires_at : null, autoSubmit);

  useEffect(() => {
    if (storageKey) sessionStorage.setItem(storageKey, JSON.stringify(answers));
  }, [answers, storageKey]);

  if (course.isLoading) return <Skeleton className="h-96" />;
  if (!course.data) return <EmptyState title="Kursus tidak ditemukan" testId="final-course-error" />;
  const c = course.data;

  if (result) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <GlassCard className="p-6 text-left sm:p-8 animate-rise" data-testid="final-result-card">
          <div className={cn("grid size-14 place-items-center rounded-2xl text-white shadow-lg", result.passed ? "bg-gradient-to-br from-[#005929] to-[#107c41]" : "bg-gradient-to-br from-rose-500 to-amber-500")}>
            {result.passed ? <Trophy className="size-7" /> : <AlertTriangle className="size-7" />}
          </div>
          <p className="overline mt-5">Hasil Tes Kelulusan</p>
          <h1 className="mt-1 text-3xl font-extrabold" data-testid="final-result-score">Skor {result.score}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{result.correct_count} dari {result.total} jawaban benar · passing grade {c.passing_grade}</p>
          <p className={cn("mt-4 rounded-xl p-3 text-sm font-semibold", result.passed ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200")} data-testid="final-result-message">
            {result.passed
              ? result.graduation_status === "lulus" ? "Selamat! Anda dinyatakan LULUS kursus ini." : "Tes lulus! Status kelulusan aktif setelah semua tugas dinilai Selesai oleh fasilitator."
              : `Belum mencapai passing grade. Sisa percobaan: ${result.max_attempts - result.attempts_used}.`}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={`/courses/${courseId}`} className={btnPrimary} data-testid="final-back-course-link">Kembali ke kursus</Link>
            {!result.passed && result.attempts_used < result.max_attempts && (
              <button type="button" className={btnGhost} onClick={() => { setResult(null); setAttempt(null); setAnswers({}); }} data-testid="final-retake-btn">
                <RotateCcw className="size-4" /> Coba lagi
              </button>
            )}
          </div>
        </GlassCard>
        {result.certificate && <CertificateCard cert={result.certificate} />}
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link to={`/courses/${courseId}`} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline" data-testid="final-back-link"><ArrowLeft className="size-4" /> {c.title}</Link>
        <GlassCard className="p-6 sm:p-8 animate-rise" data-testid="final-intro-card">
          <p className="overline">Final Assessment</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Tes Kelulusan · {c.title}</h1>
          <ul className="mt-5 space-y-2 text-sm">
            <li className="flex gap-2"><Timer className="size-4 text-gold" /> Durasi {c.final_duration_minutes} menit, terkirim otomatis saat waktu habis</li>
            <li className="flex gap-2"><ShieldCheck className="size-4 text-gold" /> {c.final_question_count} soal pilihan ganda, dinilai otomatis</li>
            <li className="flex gap-2"><Trophy className="size-4 text-gold" /> Passing grade ≥ {c.passing_grade}</li>
            <li className="flex gap-2"><RotateCcw className="size-4 text-gold" /> Percobaan terpakai {c.final_attempts_used} dari {c.max_attempts}</li>
          </ul>
          <button type="button" className={cn(btnGold, "mt-6")} disabled={start.isPending} onClick={() => start.mutate()} data-testid="final-begin-btn">
            {start.isPending ? <Loader2 className="size-4 animate-spin" /> : <Timer className="size-4" />} {c.active_attempt ? "Lanjutkan Tes" : "Mulai Sekarang"}
          </button>
        </GlassCard>
      </div>
    );
  }

  const mm = String(Math.floor((left ?? 0) / 60)).padStart(2, "0");
  const ss = String((left ?? 0) % 60).padStart(2, "0");
  const answered = attempt.questions.filter((q) => (answers[q.id] ?? "").trim() !== "").length;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="glass-strong sticky top-20 z-10 mb-5 flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{c.title}</p>
          <p className="text-xs text-muted-foreground">{answered}/{attempt.questions.length} terjawab · percobaan {attempt.attempts_used}/{attempt.max_attempts}</p>
        </div>
        <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 font-mono text-lg font-bold tabular-nums", (left ?? 0) <= 60 ? "bg-rose-500/15 text-rose-600 dark:text-rose-300" : "bg-brand-soft text-brand")} data-testid="final-timer">
          <Timer className="size-4" /> {mm}:{ss}
        </div>
      </div>
      <ol className="space-y-4">
        {attempt.questions.map((q, i) => (
          <GlassCard key={q.id} className="p-5" data-testid={`final-question-${i}`}>
            <p className="font-semibold">
              <span className="mr-2 text-gold">{i + 1}.</span>{q.prompt}
            </p>
            <div className="mt-3 grid gap-2">
              {q.options.map((opt, oi) => {
                const picked = answers[q.id] === String(oi);
                return (
                  <button key={oi} type="button" onClick={() => setAnswers((a) => ({ ...a, [q.id]: String(oi) }))} data-testid={`final-q${i}-option-${oi}`}
                    className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors duration-150",
                      picked ? "border-primary bg-brand-soft" : "border-border hover:bg-white/70 dark:hover:bg-white/10")}>
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold", picked ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{String.fromCharCode(65 + oi)}</span>
                    {opt}
                  </button>
                );
              })}
            </div>
          </GlassCard>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <button type="button" className={btnPrimary} disabled={submitting} data-testid="final-submit-btn">
                {submitting ? <><Loader2 className="size-4 animate-spin" /> Menilai…</> : "Kumpulkan Jawaban"}
              </button>
            }
          />
          <AlertDialogContent data-testid="final-submit-confirm-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>Kumpulkan Jawaban Tes?</AlertDialogTitle>
              <AlertDialogDescription>
                Anda telah menjawab {answered} dari {attempt.questions.length} soal.
                {answered < attempt.questions.length && ` Masih ada ${attempt.questions.length - answered} soal yang belum dijawab.`}
                {" "}Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Periksa Lagi</AlertDialogCancel>
              <AlertDialogAction onClick={() => submitMutate(answers)} data-testid="final-submit-confirm-btn">
                Ya, Kumpulkan
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {answered < attempt.questions.length && <span className="text-xs text-muted-foreground">{attempt.questions.length - answered} soal belum dijawab</span>}
      </div>
    </div>
  );
}
