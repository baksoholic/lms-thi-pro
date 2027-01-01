import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, Sparkles, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import { btnPrimary, btnGhost } from "@/components/common";
import { TypingOnlyTextarea } from "@/components/courses/TypingOnlyTextarea";
import type { ModuleView, QuizResult } from "@/lib/types";

export function ModuleQuiz({ courseId, module }: { courseId: string; module: ModuleView }) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const submit = useMutation({
    mutationFn: () => apiPost<QuizResult>(`/courses/${courseId}/modules/${module.id}/quiz`, { answers }),
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["course", courseId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Kuis dinilai — skor ${r.score}`);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengirim kuis")),
  });
  const byId = Object.fromEntries((result?.results ?? []).map((r) => [r.question_id, r]));
  const allAnswered = module.quiz.every((q) => (answers[q.id] ?? "").trim() !== "");

  return (
    <div data-testid="module-quiz">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-brand">{module.quiz.length} soal</span>
        {module.quiz_best !== null && <span className="rounded-full bg-gold-soft px-2.5 py-1 font-semibold text-amber-800 dark:text-gold" data-testid="quiz-best-score">Skor terbaik: {module.quiz_best}</span>}
        <span className="text-muted-foreground">{module.quiz_attempts}× dikerjakan</span>
      </div>
      <ol className="space-y-5">
        {module.quiz.map((q, i) => {
          const r = byId[q.id];
          return (
            <li key={q.id} className="rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5" data-testid={`quiz-question-${i}`}>
              <p
                className={cn("text-sm font-semibold", q.type === "essay" && "select-none")}
                onCopy={q.type === "essay" ? (e) => e.preventDefault() : undefined}
              >
                <span className="mr-2 text-gold">{i + 1}.</span>{q.prompt}
              </p>
              {q.type === "mcq" ? (
                <div className="mt-3 grid gap-2">
                  {q.options.map((opt, oi) => {
                    const picked = answers[q.id] === String(oi);
                    const isKey = r && r.correct_index === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        disabled={!!result}
                        onClick={() => setAnswers((a) => ({ ...a, [q.id]: String(oi) }))}
                        data-testid={`quiz-q${i}-option-${oi}`}
                        className={cn(
                          "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors duration-150",
                          picked ? "border-primary bg-brand-soft" : "border-border hover:bg-white/70 dark:hover:bg-white/10",
                          r && isKey && "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15",
                          r && picked && !isKey && "border-rose-400 bg-rose-50 dark:bg-rose-500/10",
                        )}
                      >
                        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold", picked ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                          {String.fromCharCode(65 + oi)}
                        </span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-3">
                  <TypingOnlyTextarea
                    rows={4}
                    disabled={!!result}
                    value={answers[q.id] ?? ""}
                    onChange={(val) => setAnswers((a) => ({ ...a, [q.id]: val }))}
                    placeholder="Tulis jawaban singkat Anda dengan mengetik langsung…"
                    data-testid={`quiz-q${i}-essay`}
                  />
                </div>
              )}
              <AnimatePresence>
                {r && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, y: -4 }}
                    animate={{ opacity: 1, height: "auto", y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    className={cn("mt-3 flex gap-2 overflow-hidden rounded-xl p-3 text-sm",
                      r.type === "essay" ? "bg-gold-soft/70 text-amber-950 dark:text-amber-100" : r.correct ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100" : "bg-rose-50 text-rose-900 dark:bg-rose-500/10 dark:text-rose-100")}
                    data-testid={`quiz-q${i}-feedback`}
                  >
                    {r.type === "essay" ? <Sparkles className="mt-0.5 size-4 shrink-0 text-gold" /> : r.correct ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
                    <div>
                      {r.type === "essay" && <p className="text-xs font-bold uppercase tracking-wider">Umpan balik AI {r.score !== null && `· ${r.score}/100`}</p>}
                      <p>{r.feedback}</p>
                      {r.type === "essay" && r.model_answer && <p className="mt-2 text-xs opacity-80"><strong>Contoh jawaban ideal:</strong> {r.model_answer}</p>}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {result ? (
          <>
            <div className="rounded-xl bg-gradient-to-r from-[#005929] to-[#107c41] px-4 py-2.5 text-sm font-bold text-white" data-testid="quiz-result-score">Skor Anda: {result.score}</div>
            <button type="button" className={btnGhost} onClick={() => { setResult(null); setAnswers({}); }} data-testid="quiz-retry-btn">
              <RotateCcw className="size-4" /> Ulangi kuis
            </button>
          </>
        ) : (
          <button type="button" className={btnPrimary} disabled={!allAnswered || submit.isPending} onClick={() => submit.mutate()} data-testid="quiz-submit-btn">
            {submit.isPending ? <><Loader2 className="size-4 animate-spin" /> Menilai jawaban…</> : "Kirim Jawaban"}
          </button>
        )}
        {!allAnswered && !result && <span className="text-xs text-muted-foreground">Jawab semua soal untuk mengirim.</span>}
      </div>
    </div>
  );
}
