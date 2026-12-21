import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UploadCloud, FileText, ExternalLink, Loader2, CalendarDays, MessageSquareQuote } from "lucide-react";
import { toast } from "sonner";
import { apiUpload } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { btnPrimary, StatusBadge } from "@/components/common";
import { TypingOnlyTextarea } from "@/components/courses/TypingOnlyTextarea";
import type { Assignment, Submission } from "@/lib/types";

const ACCEPT = ".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp";

export function SubmissionFileLink({ submission }: { submission: Submission }) {
  const href = submission.file.storage === "google_drive" && submission.file.drive_link
    ? submission.file.drive_link
    : `/api/submissions/${submission.id}/file`;
  return (
    <a href={href} target="_blank" rel="noreferrer" data-testid={`submission-file-link-${submission.id}`}
      className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-white/60 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white dark:bg-white/5 dark:hover:bg-white/10">
      <FileText className="size-3.5 shrink-0 text-brand" />
      <span className="truncate">{submission.file.filename}</span>
      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand">{submission.file.storage === "google_drive" ? "Google Drive" : "Penyimpanan LMS"}</span>
      <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}

export function AssignmentPanel({ courseId, moduleId, assignment, submission }: {
  courseId: string; moduleId: string; assignment: Assignment; submission: Submission | null;
}) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("file", file as File);
      form.append("note", note);
      return apiUpload<Submission>(`/courses/${courseId}/modules/${moduleId}/submission`, form);
    },
    onSuccess: () => {
      toast.success("Tugas berhasil dikumpulkan — menunggu review fasilitator");
      setFile(null);
      setNote("");
      if (inputRef.current) inputRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["course", courseId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["my-submissions"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah tugas")),
  });
  const locked = submission?.status === "selesai";

  return (
    <div data-testid="assignment-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">{assignment.title}</h3>
          {assignment.due_date && (
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5" /> Tenggat {fmtDate(assignment.due_date)}</p>
          )}
        </div>
        <StatusBadge status={submission?.status ?? "belum"} testId="assignment-status-badge" />
      </div>
      {assignment.instructions && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{assignment.instructions}</p>}

      {submission && (
        <div className="mt-4 space-y-3 rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5" data-testid="assignment-current-submission">
          <div className="flex flex-wrap items-center gap-2">
            <SubmissionFileLink submission={submission} />
            <span className="text-xs text-muted-foreground">dikumpulkan {fmtDate(submission.submitted_at, true)}</span>
          </div>
          {submission.grade !== null && <p className="text-sm">Nilai: <strong className="text-lg text-brand" data-testid="assignment-grade">{submission.grade}</strong></p>}
          {submission.feedback && (
            <div className="flex gap-2 rounded-xl bg-gold-soft/70 p-3 text-sm text-amber-950 dark:text-amber-100" data-testid="assignment-feedback">
              <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-gold" />
              <p><strong>Catatan fasilitator:</strong> {submission.feedback}</p>
            </div>
          )}
        </div>
      )}

      {!locked && (
        <div className="mt-4 space-y-3">
          <label
            className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-brand-soft/40 p-6 text-center transition-colors hover:border-primary/60 hover:bg-brand-soft/70"
            data-testid="assignment-dropzone"
          >
            <UploadCloud className="size-7 text-brand" />
            <span className="text-sm font-semibold">{file ? file.name : submission ? "Unggah revisi / berkas baru" : "Pilih berkas tugas"}</span>
            <span className="text-xs text-muted-foreground">PDF, DOCX, PPTX, atau gambar · maks 15 MB · tersimpan ke Google Drive bila sudah dikonfigurasi</span>
            <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" data-testid="assignment-file-input"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <TypingOnlyTextarea
            rows={3}
            value={note}
            onChange={setNote}
            placeholder="Catatan atau ringkasan jawaban untuk fasilitator (opsional)"
            hint="Ketik langsung catatan tugas — copy/paste dan drag-drop dinonaktifkan."
            data-testid="assignment-note-input"
          />
          <button type="button" className={btnPrimary} disabled={!file || upload.isPending} onClick={() => upload.mutate()} data-testid="assignment-submit-btn">
            {upload.isPending ? <><Loader2 className="size-4 animate-spin" /> Mengunggah…</> : submission ? "Kirim Ulang Tugas" : "Kumpulkan Tugas"}
          </button>
        </div>
      )}
    </div>
  );
}
