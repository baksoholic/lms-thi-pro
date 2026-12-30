import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ShieldX, Loader2 } from "lucide-react";
import { ThemeToggle } from "@/components/common";
import { Brand } from "@/components/layout/AppShell";
import { useBranding } from "@/hooks/useBranding";
import { apiGet } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import type { CertificateVerify } from "@/lib/types";

/** Public page opened from the QR code on a certificate — no login required. */
export default function VerifyCertificate() {
  const { serial = "" } = useParams();
  const { data: branding } = useBranding();
  const appName = branding?.app_name || "THI Learning Ecosystem";
  const institutionName = branding?.institution_name || "YPI Tunas Harapan Ilahi";
  const { data, isLoading, isError } = useQuery({
    queryKey: ["verify", serial],
    queryFn: () => apiGet<CertificateVerify>(`/certificates/verify/${encodeURIComponent(serial)}`),
    retry: false,
  });

  const isOffline = data?.source === "offline";

  return (
    <div className="mesh-bg min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-between"><Brand /><ThemeToggle /></div>
        <div className="glass-strong rounded-3xl p-6 sm:p-10 animate-rise">
          <p className="overline">Verifikasi Sertifikat Resmi · {institutionName}</p>
          {isLoading ? (
            <p className="mt-6 flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Memeriksa sertifikat…</p>
          ) : isError || !data ? (
            <div className="mt-6" data-testid="verify-invalid">
              <div className="flex items-center gap-3 text-rose-600 dark:text-rose-300">
                <ShieldX className="size-9" />
                <h1 className="text-2xl font-extrabold">Sertifikat tidak ditemukan</h1>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Nomor <span className="font-mono font-semibold">{serial}</span> tidak terdaftar di {appName}. Sertifikat ini kemungkinan tidak sah.
              </p>
            </div>
          ) : (
            <div className="mt-6" data-testid="verify-valid">
              <div className="flex items-center gap-3 text-emerald-700 dark:text-emerald-300">
                <BadgeCheck className="size-10" />
                <h1 className="text-2xl font-extrabold">Sertifikat Sah</h1>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Sertifikat {isOffline ? "pelatihan offline" : "kelulusan kursus"} ini benar-benar diterbitkan oleh {appName}.
              </p>
              <dl className="mt-6 grid gap-4 rounded-2xl border border-border bg-white/40 p-5 text-sm sm:grid-cols-2 dark:bg-white/5">
                <div><dt className="text-xs text-muted-foreground">Nama</dt><dd className="mt-1 font-bold" data-testid="verify-name">{data.user_name}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Unit</dt><dd className="mt-1 font-semibold">{data.unit}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{isOffline ? "Pelatihan Offline" : "Kursus"}</dt><dd className="mt-1 font-bold text-brand" data-testid="verify-course">{data.course_title}</dd></div>
                {isOffline ? (
                  <>
                    <div><dt className="text-xs text-muted-foreground">Waktu Pelatihan</dt><dd className="mt-1 font-semibold">{data.training_date || "-"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Pemateri</dt><dd className="mt-1 font-semibold">{data.instructor || "-"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Jumlah Jam</dt><dd className="mt-1 text-xl font-extrabold text-gold">{data.duration_hours ?? "-"} JP</dd></div>
                  </>
                ) : (
                  <div><dt className="text-xs text-muted-foreground">Nilai tes kelulusan</dt><dd className="mt-1 text-xl font-extrabold text-gold">{data.score}</dd></div>
                )}
                <div><dt className="text-xs text-muted-foreground">Tanggal terbit</dt><dd className="mt-1 font-semibold">{fmtDate(data.issued_at)}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">No. sertifikat</dt><dd className="mt-1 font-mono font-semibold" data-testid="verify-serial">{data.serial}</dd></div>
              </dl>
            </div>
          )}
          <Link to="/login" className="mt-8 inline-block text-sm font-semibold text-brand hover:underline" data-testid="verify-login-link">Masuk ke {appName}</Link>
        </div>
      </div>
    </div>
  );
}
