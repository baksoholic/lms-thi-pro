import { Award, Printer, BadgeCheck, ShieldCheck, FileDown } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useBranding } from "@/hooks/useBranding";
import { fmtDate } from "@/lib/format";
import type { Certificate } from "@/lib/types";

function fmtHours(h?: number | null) {
  if (h === null || h === undefined) return "-";
  return Number.isInteger(h) ? String(h) : String(h);
}

export function CertificateCard({ cert, printable = true }: { cert: Certificate; printable?: boolean }) {
  const isOffline = cert.source === "offline";
  const verifyUrl = `${window.location.origin}/verify/${cert.serial}`;
  const { data: branding } = useBranding();
  const appName = branding?.app_name || "THI Learning Ecosystem";
  const institutionName = branding?.institution_name || "YPI Tunas Harapan Ilahi";
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#d97706] via-amber-300 to-[#005929] p-[2px] shadow-2xl animate-rise" data-testid={`certificate-card-${cert.serial}`}>
      <div className="relative overflow-hidden rounded-[22px] bg-[#fffdf7] p-6 text-[#0d1f14] sm:p-8 dark:bg-[#0b2416] dark:text-emerald-50">
        <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-amber-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-emerald-500/15 blur-2xl" />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#d97706]">
              {isOffline ? "Sertifikat Pelatihan Offline" : "Sertifikat Kelulusan"}
            </p>
            <p className="mt-1 text-xs text-[#3b5c49] dark:text-emerald-200/70">{appName} · {institutionName}</p>
          </div>
          {branding?.has_logo && branding.logo_url ? (
            <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-lg ring-2 ring-amber-300/60">
              <img src={branding.logo_url} alt={institutionName} className="size-full object-contain" />
            </div>
          ) : (
            <div className="grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#d97706] to-[#f59e0b] text-white shadow-lg ring-4 ring-amber-200/50">
              <Award className="size-7" />
            </div>
          )}
        </div>
        <p className="relative mt-6 text-sm text-[#3b5c49] dark:text-emerald-200/70">Diberikan kepada</p>
        <p className="relative mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl" data-testid="certificate-name">{cert.user_name}</p>
        <p className="relative text-xs text-[#3b5c49] dark:text-emerald-200/70"><span className="font-mono">{cert.employee_id}</span> · {cert.unit}</p>
        <p className="relative mt-4 text-sm text-[#3b5c49] sm:pr-32 dark:text-emerald-200/70">
          {isOffline
            ? "sebagai peserta yang telah mengikuti pelatihan tatap muka (offline)"
            : "atas keberhasilan menyelesaikan seluruh materi, tugas, dan tes kelulusan kursus"}
        </p>
        <p className="relative mt-1 text-lg font-bold text-[#005929] sm:pr-32 dark:text-emerald-300" data-testid="certificate-course">{cert.course_title}</p>
        {isOffline && (
          <p className="relative mt-1.5 text-xs text-[#3b5c49] sm:pr-32 dark:text-emerald-200/80">
            {cert.training_date && <>Waktu: <strong>{cert.training_date}</strong></>}
            {cert.instructor && <> · Pemateri: <strong>{cert.instructor}</strong></>}
          </p>
        )}
        <div className="absolute bottom-24 right-6 hidden flex-col items-center gap-1 sm:flex sm:right-8" data-testid="certificate-qr">
          <div className="rounded-xl bg-white p-2 shadow-md ring-1 ring-[#005929]/15">
            <QRCodeSVG value={verifyUrl} size={84} fgColor="#005929" level="M" />
          </div>
          <span className="text-[9px] font-semibold uppercase tracking-wider text-[#3b5c49] dark:text-emerald-200/70">Pindai untuk verifikasi</span>
        </div>
        <div className="mt-4 flex items-center gap-3 sm:hidden" data-testid="certificate-qr-mobile">
          <div className="rounded-lg bg-white p-1.5 ring-1 ring-[#005929]/15"><QRCodeSVG value={verifyUrl} size={64} fgColor="#005929" /></div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3b5c49] dark:text-emerald-200/70">Pindai untuk verifikasi</span>
        </div>
        <div className="relative mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-[#005929]/15 pt-4 dark:border-emerald-300/15">
          <div className="flex flex-wrap gap-6 text-xs">
            {isOffline ? (
              <div><p className="text-[#3b5c49] dark:text-emerald-200/70">Jumlah Jam</p><p className="text-xl font-extrabold text-[#d97706]" data-testid="certificate-hours">{fmtHours(cert.duration_hours)} JP</p></div>
            ) : (
              <div><p className="text-[#3b5c49] dark:text-emerald-200/70">Nilai Tes</p><p className="text-xl font-extrabold text-[#d97706]" data-testid="certificate-score">{cert.score}</p></div>
            )}
            <div><p className="text-[#3b5c49] dark:text-emerald-200/70">Tanggal terbit</p><p className="mt-1 font-semibold">{fmtDate(cert.issued_at)}</p></div>
            <div><p className="text-[#3b5c49] dark:text-emerald-200/70">No. Sertifikat</p><p className="mt-1 font-mono font-semibold" data-testid="certificate-serial">{cert.serial}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
              <BadgeCheck className="size-3.5" /> {isOffline ? "PESERTA" : "LULUS"}
            </span>
            <a href={verifyUrl} target="_blank" rel="noreferrer" data-testid="certificate-verify-link"
              className="inline-flex items-center gap-1 rounded-full border border-[#005929]/20 px-3 py-1 text-xs font-semibold transition-colors hover:bg-[#005929]/5 print:hidden dark:border-emerald-300/20">
              <ShieldCheck className="size-3.5" /> Verifikasi
            </a>
            <a href={`/api/certificates/${cert.serial}/pdf`} download data-testid="certificate-pdf-download-btn"
              className="inline-flex items-center gap-1 rounded-full bg-[#005929] px-3 py-1 text-xs font-semibold text-white transition-transform hover:-translate-y-0.5 print:hidden dark:bg-emerald-500 dark:text-emerald-950">
              <FileDown className="size-3.5" /> Unduh PDF
            </a>
            {printable && (
              <button type="button" onClick={() => window.print()} data-testid="certificate-print-btn"
                className="inline-flex items-center gap-1 rounded-full border border-[#005929]/20 px-3 py-1 text-xs font-semibold transition-colors hover:bg-[#005929]/5 print:hidden dark:border-emerald-300/20">
                <Printer className="size-3.5" /> Cetak
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
