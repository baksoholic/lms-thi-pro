import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2, Save, ChevronDown, ChevronUp, Loader2, ArrowLeft, Video, UploadCloud, FileText, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { GlassCard, PageHeader, Skeleton, btnPrimary, btnGhost, inputCls } from "@/components/common";
import { apiGet, apiPost, apiPut, apiUpload } from "@/lib/api";
import { errMsg, toEmbed } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useUnitCodes } from "@/hooks/useUnits";
import { usePositions } from "@/hooks/usePositions";
import type { Course, CourseIn, Module, ModuleMaterial, Question } from "@/lib/types";

const uid = () => crypto.randomUUID();
const newQuestion = (type: "mcq" | "essay" = "mcq"): Question => ({
  id: uid(), type, prompt: "", options: type === "mcq" ? ["", ""] : [], correct_index: type === "mcq" ? 0 : null, explanation: "", model_answer: "",
});
const newModule = (n: number): Module => ({
  id: uid(), title: `Pertemuan ${n}`, description: "", video_url: "", content: "", duration_minutes: 20, assignment: null, materials: [], quiz: [],
});
const emptyCourse = (units: string[]): CourseIn => ({
  title: "", description: "", category: "Pedagogik", units, target_positions: [], thumbnail: "", passing_grade: 75, max_attempts: 3,
  final_duration_minutes: 20, deadline: null, is_active: true, modules: [newModule(1)], final_questions: [],
});

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cn("block text-sm font-semibold", className)}>{label}<div className="mt-1.5 font-normal">{children}</div></label>;
}

function QuestionEditor({ q, idx, onChange, onRemove, allowEssay, testPrefix }: {
  q: Question; idx: number; onChange: (q: Question) => void; onRemove: () => void; allowEssay: boolean; testPrefix: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-white/40 p-3 dark:bg-white/5" data-testid={`${testPrefix}-${idx}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-gold">Soal {idx + 1}</span>
        {allowEssay && (
          <select value={q.type} onChange={(e) => onChange({ ...newQuestion(e.target.value as "mcq" | "essay"), id: q.id, prompt: q.prompt })}
            className="rounded-lg border border-input bg-transparent px-2 py-1 text-xs" data-testid={`${testPrefix}-${idx}-type`}>
            <option value="mcq">Pilihan ganda</option>
            <option value="essay">Esai singkat</option>
          </select>
        )}
        <button type="button" onClick={onRemove} className="ml-auto rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10" aria-label="Hapus soal" data-testid={`${testPrefix}-${idx}-remove`}><Trash2 className="size-4" /></button>
      </div>
      <textarea rows={2} value={q.prompt} onChange={(e) => onChange({ ...q, prompt: e.target.value })} placeholder="Tulis pertanyaan…" className={cn(inputCls, "mt-2")} data-testid={`${testPrefix}-${idx}-prompt`} />
      {q.type === "mcq" ? (
        <div className="mt-2 space-y-1.5">
          {q.options.map((opt, oi) => (
            <div key={oi} className="flex items-center gap-2">
              <input type="radio" name={`key-${q.id}`} checked={q.correct_index === oi} onChange={() => onChange({ ...q, correct_index: oi })} title="Kunci jawaban" data-testid={`${testPrefix}-${idx}-key-${oi}`} className="accent-[#005929]" />
              <input value={opt} onChange={(e) => onChange({ ...q, options: q.options.map((o, j) => (j === oi ? e.target.value : o)) })} placeholder={`Opsi ${String.fromCharCode(65 + oi)}`} className={inputCls} data-testid={`${testPrefix}-${idx}-option-${oi}`} />
              {q.options.length > 2 && (
                <button type="button" className="rounded p-1 text-muted-foreground hover:text-rose-600" aria-label="Hapus opsi"
                  onClick={() => onChange({ ...q, options: q.options.filter((_, j) => j !== oi), correct_index: q.correct_index === oi ? 0 : (q.correct_index ?? 0) > oi ? (q.correct_index ?? 1) - 1 : q.correct_index })}>
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {q.options.length < 6 && <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => onChange({ ...q, options: [...q.options, ""] })} data-testid={`${testPrefix}-${idx}-add-option`}>+ Tambah opsi</button>}
            <span className="text-[11px] text-muted-foreground">Pilih bulatan sebagai kunci jawaban</span>
          </div>
          <input value={q.explanation} onChange={(e) => onChange({ ...q, explanation: e.target.value })} placeholder="Penjelasan (umpan balik otomatis, opsional)" className={inputCls} />
        </div>
      ) : (
        <textarea rows={2} value={q.model_answer} onChange={(e) => onChange({ ...q, model_answer: e.target.value })} placeholder="Contoh jawaban ideal (acuan penilaian AI)" className={cn(inputCls, "mt-2")} data-testid={`${testPrefix}-${idx}-model-answer`} />
      )}
    </div>
  );
}

function ModuleEditor({ m, idx, total, onChange, onRemove, onMove }: {
  m: Module; idx: number; total: number; onChange: (m: Module) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void;
}) {
  const [open, setOpen] = useState(idx === 0);
  const fileRef = useRef<HTMLInputElement>(null);
  const embed = toEmbed(m.video_url);
  const uploadMat = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiUpload<ModuleMaterial>("/admin/modules/material", form);
    },
    onSuccess: (mat) => {
      onChange({ ...m, materials: [...(m.materials ?? []), mat] });
      toast.success(`Berkas "${mat.filename}" diunggah`);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah berkas modul")),
  });
  return (
    <GlassCard className="p-4" data-testid={`builder-module-${idx}`}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left" data-testid={`builder-module-${idx}-toggle`}>
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          <span className="truncate font-semibold">{m.title || `Modul ${idx + 1}`}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{m.quiz.length} soal{m.assignment ? " · tugas" : ""}</span>
        </button>
        <button type="button" disabled={idx === 0} onClick={() => onMove(-1)} className="rounded p-1.5 hover:bg-white/60 disabled:opacity-30 dark:hover:bg-white/10" aria-label="Naikkan"><ChevronUp className="size-4" /></button>
        <button type="button" disabled={idx === total - 1} onClick={() => onMove(1)} className="rounded p-1.5 hover:bg-white/60 disabled:opacity-30 dark:hover:bg-white/10" aria-label="Turunkan"><ChevronDown className="size-4" /></button>
        <button type="button" onClick={onRemove} className="rounded p-1.5 text-rose-600 hover:bg-rose-500/10" aria-label="Hapus modul" data-testid={`builder-module-${idx}-remove`}><Trash2 className="size-4" /></button>
      </div>
      {open && (
        <div className="mt-4 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Judul modul / pertemuan"><input value={m.title} onChange={(e) => onChange({ ...m, title: e.target.value })} className={inputCls} data-testid={`builder-module-${idx}-title`} /></Field>
            <Field label="Durasi (menit)">
              <input
                type="number"
                min={1}
                value={m.duration_minutes === 0 ? "" : m.duration_minutes}
                onChange={(e) => {
                  const raw = e.target.value;
                  onChange({ ...m, duration_minutes: raw === "" ? 0 : Math.max(0, Number(raw) || 0) });
                }}
                onBlur={() => {
                  if (!m.duration_minutes || m.duration_minutes < 1) {
                    onChange({ ...m, duration_minutes: 1 });
                  }
                }}
                className={inputCls}
                data-testid={`builder-module-${idx}-duration`}
              />
            </Field>
          </div>
          <Field label="Ringkasan"><input value={m.description} onChange={(e) => onChange({ ...m, description: e.target.value })} className={inputCls} /></Field>
          <Field label="Link video (YouTube, Google Drive, atau Vimeo)">
            <div className="flex items-center gap-2">
              <input value={m.video_url} onChange={(e) => onChange({ ...m, video_url: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" className={inputCls} data-testid={`builder-module-${idx}-video`} />
              {m.video_url && <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold", embed ? "bg-brand-soft text-brand" : "bg-rose-100 text-rose-700")}><Video className="size-3" />{embed ? embed.provider : "Tidak dikenali"}</span>}
            </div>
          </Field>
          <Field label="Materi tertulis"><textarea rows={5} value={m.content} onChange={(e) => onChange({ ...m, content: e.target.value })} className={inputCls} data-testid={`builder-module-${idx}-content`} /></Field>

          <div className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">Berkas Modul (Unduhan Peserta)</p>
                <p className="text-[11px] text-muted-foreground">PDF, DOCX, PPTX, XLSX, ZIP, atau gambar · maks 25 MB · otomatis ke Google Drive jika sudah dikonfigurasi</p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.pptx,.xlsx,.zip,.png,.jpg,.jpeg,.webp"
                className="sr-only"
                data-testid={`builder-module-${idx}-material-input`}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadMat.mutate(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploadMat.isPending}
                onClick={() => fileRef.current?.click()}
                className={cn(btnGhost, "py-1.5 text-xs")}
                data-testid={`builder-module-${idx}-material-upload-btn`}
              >
                {uploadMat.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <UploadCloud className="size-3.5" />}
                Unggah Modul
              </button>
            </div>
            {(m.materials?.length ?? 0) > 0 && (
              <ul className="mt-3 space-y-1.5">
                {m.materials!.map((mat) => (
                  <li key={mat.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-white/50 px-3 py-2 text-xs dark:bg-white/5">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="size-3.5 shrink-0 text-brand" />
                      <span className="truncate font-semibold">{mat.filename}</span>
                      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                        {mat.storage === "google_drive" ? "Google Drive" : "Penyimpanan LMS"}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {mat.drive_link && (
                        <a href={mat.drive_link} target="_blank" rel="noreferrer" className="text-brand hover:underline" title="Buka di Google Drive">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onChange({ ...m, materials: (m.materials ?? []).filter((x) => x.id !== mat.id) })}
                        className="rounded p-1 text-rose-600 hover:bg-rose-500/10"
                        aria-label="Hapus berkas modul"
                        data-testid={`builder-module-${idx}-material-remove-${mat.id}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-border p-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="accent-[#005929]" checked={!!m.assignment} data-testid={`builder-module-${idx}-has-assignment`}
                onChange={(e) => onChange({ ...m, assignment: e.target.checked ? { title: "Tugas", instructions: "", due_date: null } : null })} />
              Modul ini memiliki tugas berkas
            </label>
            {m.assignment && (
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px]">
                <input value={m.assignment.title} onChange={(e) => onChange({ ...m, assignment: { ...m.assignment!, title: e.target.value } })} placeholder="Judul tugas" className={inputCls} data-testid={`builder-module-${idx}-assignment-title`} />
                <input type="date" value={m.assignment.due_date ?? ""} onChange={(e) => onChange({ ...m, assignment: { ...m.assignment!, due_date: e.target.value || null } })} className={inputCls} />
                <textarea rows={2} value={m.assignment.instructions} onChange={(e) => onChange({ ...m, assignment: { ...m.assignment!, instructions: e.target.value } })} placeholder="Instruksi tugas" className={cn(inputCls, "sm:col-span-2")} />
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Kuis formatif</p>
            <div className="grid gap-3">
              {m.quiz.map((q, qi) => (
                <QuestionEditor key={q.id} q={q} idx={qi} allowEssay testPrefix={`builder-module-${idx}-quiz`}
                  onChange={(nq) => onChange({ ...m, quiz: m.quiz.map((x) => (x.id === q.id ? nq : x)) })}
                  onRemove={() => onChange({ ...m, quiz: m.quiz.filter((x) => x.id !== q.id) })} />
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" className={cn(btnGhost, "py-1.5 text-xs")} onClick={() => onChange({ ...m, quiz: [...m.quiz, newQuestion("mcq")] })} data-testid={`builder-module-${idx}-add-mcq`}><Plus className="size-3.5" /> Pilihan ganda</button>
              <button type="button" className={cn(btnGhost, "py-1.5 text-xs")} onClick={() => onChange({ ...m, quiz: [...m.quiz, newQuestion("essay")] })} data-testid={`builder-module-${idx}-add-essay`}><Plus className="size-3.5" /> Esai singkat</button>
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
}

function Builder({ initial, courseId }: { initial: CourseIn; courseId?: string }) {
  const [c, setC] = useState<CourseIn>(initial);
  const [customPos, setCustomPos] = useState("");
  const unitCodes = useUnitCodes();
  const positions = usePositions();
  const thumbRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const uploadThumb = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiUpload<{ url: string }>("/admin/courses/thumbnail", form);
    },
    onSuccess: (res) => {
      setC((p) => ({ ...p, thumbnail: res.url }));
      toast.success("Gambar sampul diunggah");
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah gambar sampul")),
  });
  const save = useMutation({
    mutationFn: () => (courseId ? apiPut<Course>(`/admin/courses/${courseId}`, c) : apiPost<Course>("/admin/courses", c)),
    onSuccess: (saved) => {
      toast.success("Kursus tersimpan");
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["course", saved.id] });
      qc.invalidateQueries({ queryKey: ["admin-course", saved.id] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      navigate("/admin/courses");
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan kursus")),
  });
  const set = <K extends keyof CourseIn>(k: K, v: CourseIn[K]) => setC((p) => ({ ...p, [k]: v }));
  const move = (i: number, dir: -1 | 1) => {
    const mods = [...c.modules];
    [mods[i], mods[i + dir]] = [mods[i + dir], mods[i]];
    set("modules", mods);
  };
  const valid = c.title.trim().length >= 3 && c.units.length > 0;

  return (
    <>
      <Link to="/admin/courses" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline" data-testid="builder-back-link"><ArrowLeft className="size-4" /> Kelola Kursus</Link>
      <PageHeader overline="Course Builder" title={courseId ? "Ubah Kursus" : "Kursus Baru"}
        actions={<button type="button" className={btnPrimary} disabled={!valid || save.isPending} onClick={() => save.mutate()} data-testid="builder-save-btn">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan Kursus
        </button>} />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <GlassCard className="grid gap-4 p-5">
            <Field label="Judul kursus"><input value={c.title} onChange={(e) => set("title", e.target.value)} className={inputCls} placeholder="mis. Literasi Digital untuk Guru" data-testid="builder-title-input" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kategori"><input value={c.category} onChange={(e) => set("category", e.target.value)} className={inputCls} data-testid="builder-category-input" /></Field>
              <Field label="Batas akhir kursus"><input type="date" value={c.deadline ?? ""} onChange={(e) => set("deadline", e.target.value || null)} className={inputCls} data-testid="builder-deadline-input" /></Field>
            </div>
            <Field label="Deskripsi"><textarea rows={3} value={c.description} onChange={(e) => set("description", e.target.value)} className={inputCls} data-testid="builder-description-input" /></Field>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Gambar sampul kursus (URL atau unggah berkas)</p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={c.thumbnail}
                  onChange={(e) => set("thumbnail", e.target.value)}
                  className={cn(inputCls, "min-w-0 flex-1")}
                  placeholder="https://… atau unggah gambar"
                  data-testid="builder-thumbnail-input"
                />
                <input
                  ref={thumbRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="sr-only"
                  data-testid="builder-thumbnail-file-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadThumb.mutate(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  disabled={uploadThumb.isPending}
                  onClick={() => thumbRef.current?.click()}
                  className={cn(btnGhost, "shrink-0")}
                  data-testid="builder-thumbnail-upload-btn"
                >
                  {uploadThumb.isPending ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />}
                  Unggah Gambar
                </button>
              </div>
              {c.thumbnail && (
                <div className="overflow-hidden rounded-xl border border-border bg-white/40 dark:bg-white/5">
                  <img src={c.thumbnail} alt="Pratinjau sampul kursus" className="h-36 w-full object-cover" data-testid="builder-thumbnail-preview" />
                </div>
              )}
            </div>
            <div>
              <p className="text-sm font-semibold">Unit sasaran</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {unitCodes.map((u) => {
                  const on = c.units.includes(u);
                  return (
                    <button key={u} type="button" onClick={() => set("units", on ? c.units.filter((x) => x !== u) : [...c.units, u])} data-testid={`builder-unit-${u.toLowerCase()}`}
                      className={cn("rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors", on ? "border-transparent bg-primary text-primary-foreground" : "border-border hover:bg-white/60 dark:hover:bg-white/10")}>{u}</button>
                  );
                })}
              </div>
              {!c.units.length && <p className="mt-1 text-xs text-rose-600">Pilih minimal satu unit.</p>}
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Target jabatan (opsional)</p>
                {(c.target_positions?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => set("target_positions", [])}
                    className="text-xs font-semibold text-brand hover:underline"
                  >
                    Reset ke Semua Jabatan
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Kosongkan jika kursus berlaku untuk semua jabatan (Guru, Staff TU, Keuangan, Bendahara, Kepala Sekolah, dll.).
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Array.from(new Set([...positions, ...(c.target_positions ?? [])])).map((p) => {
                  const targets = c.target_positions ?? [];
                  const on = targets.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => set("target_positions", on ? targets.filter((x) => x !== p) : [...targets, p])}
                      data-testid={`builder-position-${p.toLowerCase().replace(/\s+/g, "-")}`}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        on ? "border-transparent bg-amber-600 text-white" : "border-border hover:bg-white/60 dark:hover:bg-white/10",
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex gap-2">
                <input
                  value={customPos}
                  onChange={(e) => setCustomPos(e.target.value)}
                  placeholder="Tambah jabatan lain (mis. Pustakawan / Operator)…"
                  className={cn(inputCls, "max-w-sm text-xs")}
                  data-testid="builder-custom-position-input"
                />
                <button
                  type="button"
                  disabled={!customPos.trim()}
                  onClick={() => {
                    const val = customPos.trim();
                    const cur = c.target_positions ?? [];
                    if (val && !cur.includes(val)) set("target_positions", [...cur, val]);
                    setCustomPos("");
                  }}
                  className={cn(btnGhost, "py-1.5 text-xs")}
                  data-testid="builder-add-position-btn"
                >
                  <Plus className="size-3.5" /> Tambah
                </button>
              </div>
            </div>
          </GlassCard>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Modul / Pertemuan</h2>
              <button type="button" className={btnGhost} onClick={() => set("modules", [...c.modules, newModule(c.modules.length + 1)])} data-testid="builder-add-module-btn"><Plus className="size-4" /> Tambah modul</button>
            </div>
            <div className="space-y-3">
              {c.modules.map((m, i) => (
                <ModuleEditor key={m.id} m={m} idx={i} total={c.modules.length}
                  onChange={(nm) => set("modules", c.modules.map((x) => (x.id === m.id ? nm : x)))}
                  onRemove={() => set("modules", c.modules.filter((x) => x.id !== m.id))}
                  onMove={(d) => move(i, d)} />
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
          <GlassCard className="grid gap-4 p-5">
            <p className="overline">Aturan Tes Kelulusan</p>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Passing"><input type="number" min={1} max={100} value={c.passing_grade} onChange={(e) => set("passing_grade", Number(e.target.value) || 1)} className={inputCls} data-testid="builder-passing-input" /></Field>
              <Field label="Percobaan"><input type="number" min={1} max={10} value={c.max_attempts} onChange={(e) => set("max_attempts", Number(e.target.value) || 1)} className={inputCls} data-testid="builder-attempts-input" /></Field>
              <Field label="Menit"><input type="number" min={1} max={180} value={c.final_duration_minutes} onChange={(e) => set("final_duration_minutes", Number(e.target.value) || 1)} className={inputCls} data-testid="builder-duration-input" /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="accent-[#005929]" checked={c.is_active} onChange={(e) => set("is_active", e.target.checked)} data-testid="builder-active-toggle" />
              Kursus aktif (tampil untuk peserta)
            </label>
          </GlassCard>
          <GlassCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="overline">Soal Tes Kelulusan</p>
              <span className="text-xs text-muted-foreground">{c.final_questions.length} soal PG</span>
            </div>
            <div className="grid gap-3">
              {c.final_questions.map((q, i) => (
                <QuestionEditor key={q.id} q={q} idx={i} allowEssay={false} testPrefix="builder-final"
                  onChange={(nq) => set("final_questions", c.final_questions.map((x) => (x.id === q.id ? nq : x)))}
                  onRemove={() => set("final_questions", c.final_questions.filter((x) => x.id !== q.id))} />
              ))}
            </div>
            <button type="button" className={cn(btnGhost, "mt-3 w-full")} onClick={() => set("final_questions", [...c.final_questions, newQuestion("mcq")])} data-testid="builder-add-final-btn"><Plus className="size-4" /> Tambah soal</button>
          </GlassCard>
        </div>
      </div>
    </>
  );
}

export default function CourseBuilder() {
  const { courseId } = useParams();
  const unitCodes = useUnitCodes();
  const isNew = !courseId || courseId === "new";
  const { data, isLoading } = useQuery({
    queryKey: ["admin-course", courseId],
    queryFn: () => apiGet<Course>(`/admin/courses/${courseId}`),
    enabled: !isNew,
  });
  if (isNew) return <Builder initial={emptyCourse(unitCodes)} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const { id, created_at: _created, created_by: _cb, created_by_name: _cbn, ...rest } = data;
  return <Builder key={id} initial={rest} courseId={id} />;
}
