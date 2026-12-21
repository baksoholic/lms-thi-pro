import type { SubmissionStatus } from "./types";

/** Convert a YouTube / Google Drive / Vimeo share link into an embeddable URL. */
export function toEmbed(url: string): { src: string; provider: "YouTube" | "Google Drive" | "Vimeo" | "Video" } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return { src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`, provider: "YouTube" };
  const drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/);
  if (drive) return { src: `https://drive.google.com/file/d/${drive[1]}/preview`, provider: "Google Drive" };
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { src: `https://player.vimeo.com/video/${vimeo[1]}`, provider: "Vimeo" };
  return url.startsWith("https://") ? { src: url, provider: "Video" } : null;
}

export const STATUS_META: Record<SubmissionStatus | "belum", { label: string; cls: string }> = {
  belum: { label: "Belum Dikumpulkan", cls: "bg-amber-100 text-amber-800 border-amber-300/60 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/30" },
  menunggu_review: { label: "Menunggu Review", cls: "bg-sky-100 text-sky-800 border-sky-300/60 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/30" },
  perlu_revisi: { label: "Perlu Revisi", cls: "bg-rose-100 text-rose-800 border-rose-300/60 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/30" },
  selesai: { label: "Selesai", cls: "bg-emerald-100 text-emerald-800 border-emerald-300/60 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30" },
};

export const GRAD_META = {
  belum_mulai: { label: "Belum Mulai", cls: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200" },
  berjalan: { label: "Sedang Berjalan", cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  lulus: { label: "Lulus", cls: "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950" },
} as const;

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "-";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString("id-ID", {
    day: "numeric", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** Whole days from server-anchored `today` (YYYY-MM-DD) to `due` (YYYY-MM-DD). */
export function daysBetween(today: string, due: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

export function initials(name: string): string {
  return name.replace(/^(Ustadzah|Ustadz)\s+/i, "").split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

export function errMsg(e: unknown, fallback = "Terjadi kesalahan"): string {
  const body = (e as { body?: { detail?: unknown } })?.body;
  if (typeof body?.detail === "string") return body.detail;
  if (Array.isArray(body?.detail)) return "Periksa kembali isian formulir";
  return fallback;
}
