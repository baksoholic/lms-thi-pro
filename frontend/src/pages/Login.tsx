import { Navigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, ArrowRight, Sparkles, AlertTriangle, BookOpenCheck, Award, Video } from "lucide-react";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { ThemeToggle } from "@/components/common";
import { Brand } from "@/components/layout/AppShell";
import { useMeQuery } from "@/hooks/useMe";
import { apiGet } from "@/lib/api";
import type { AuthConfig } from "@/lib/types";

const HERO = "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1400&q=70";

const ERRORS: Record<string, string> = {
  state: "Sesi login kedaluwarsa atau tidak valid (validasi keamanan gagal). Silakan ulangi.",
  token: "Token dari HRMS THI tidak dapat diverifikasi. Silakan ulangi atau hubungi tim IT.",
  inactive: "Akun pegawai Anda berstatus tidak aktif di HRMS THI sehingga akses LMS ditolak.",
};

export default function Login() {
  const [params] = useSearchParams();
  const me = useMeQuery();
  const config = useQuery({ queryKey: ["auth-config"], queryFn: () => apiGet<AuthConfig>("/auth/config") });
  const error = params.get("error");

  if (me.data) return <Navigate to="/dashboard" replace />;

  return (
    <div className="mesh-bg relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -left-24 top-10 size-96 rounded-full bg-emerald-500/20 blur-3xl animate-blob" />
      <div className="pointer-events-none absolute -right-20 bottom-0 size-96 rounded-full bg-amber-400/20 blur-3xl animate-blob [animation-delay:-6s]" />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between">
          <Brand />
          <ThemeToggle />
        </div>

        <div className="my-auto grid overflow-hidden rounded-[28px] glass-strong lg:grid-cols-[1.1fr_1fr] animate-rise">
          {/* Left: brand showcase */}
          <div className="relative hidden min-h-[560px] overflow-hidden lg:block">
            <img src={HERO} alt="Pelatihan guru YPI Tunas Harapan Ilahi" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-br from-[#005929]/95 via-[#00421e]/85 to-[#005929]/60" />
            <div className="relative flex h-full flex-col p-10 text-white">
              <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
                <Sparkles className="size-3.5 text-amber-300" /> YPI Tunas Harapan Ilahi
              </span>
              <h1 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight">
                The THI Learning<br />Excellence <span className="text-amber-300">System</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-emerald-50/90">
                Ruang tumbuh profesional bagi seluruh pendidik TKIT, SDIT, SMPIT, dan SMAIT — belajar, berbagi, dan meneladani.
              </p>
              <div className="mt-8 grid gap-3">
                {[
                  { icon: Video, t: "Materi video per modul & pertemuan" },
                  { icon: BookOpenCheck, t: "Tugas, kuis, dan umpan balik fasilitator" },
                  { icon: Award, t: "Tes kelulusan & sertifikat digital" },
                ].map(({ icon: I, t }) => (
                  <div key={t} className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-3 text-sm backdrop-blur-md ring-1 ring-white/15">
                    <I className="size-4 text-amber-300" /> {t}
                  </div>
                ))}
              </div>
              <blockquote className="mt-auto border-l-2 border-amber-400 pl-4 text-sm italic text-emerald-50/90">
                “Sebaik-baik kalian adalah yang mempelajari Al-Qur'an dan mengajarkannya.”
                <span className="mt-1 block not-italic text-xs text-emerald-100/70">— HR. Bukhari</span>
              </blockquote>
            </div>
          </div>

          {/* Right: sign in */}
          <div className="flex flex-col justify-center p-6 sm:p-10">
            <p className="overline">Portal Guru & Fasilitator</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">Assalamu'alaikum 👋</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Masuk menggunakan akun pegawai Anda di HRMS THI. Profil, unit, dan jabatan akan tersinkron otomatis.
            </p>

            {error && ERRORS[error] && (
              <div className="mt-6 flex gap-3 rounded-xl border border-rose-300/60 bg-rose-50/80 p-3 text-sm text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200" data-testid="login-error">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {ERRORS[error]}
              </div>
            )}

            <a
              href="/api/auth/hrms/login"
              data-testid="hrms-sso-login-button"
              className="group mt-8 flex h-14 items-center justify-between rounded-2xl bg-gradient-to-r from-[#005929] to-[#107c41] px-5 text-white shadow-[0_10px_30px_rgba(0,89,41,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="flex items-center gap-3 font-semibold">
                <ShieldCheck className="size-5 text-amber-300" /> Masuk dengan Akun HRMS THI
              </span>
              <ArrowRight className="size-5 transition-transform duration-150 group-hover:translate-x-1" />
            </a>
            <p className="mt-2 text-xs text-muted-foreground">
              SSO aman melalui <span className="font-mono">{config.data?.hrms_url.replace("https://", "") ?? "hrms.thi.web.id"}</span>
            </p>

            {config.data?.google_enabled && (
              <>
                <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="h-px flex-1 bg-border" /> cadangan khusus admin <div className="h-px flex-1 bg-border" />
                </div>

                <button
                  type="button"
                  data-testid="google-sso-login-button"
                  onClick={() => {
                    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
                    const redirectUrl = window.location.origin + "/auth/google";
                    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
                  }}
                  className="flex h-12 items-center justify-center gap-3 rounded-2xl border border-border bg-white/60 text-sm font-semibold transition-colors duration-150 hover:bg-white/90 active:scale-[0.98] dark:bg-white/5 dark:hover:bg-white/10"
                >
                  <SiGoogle size={16} /> Masuk dengan Google (Admin)
                </button>
                <p className="mt-2 text-xs text-muted-foreground">Hanya untuk email admin yang terdaftar di LMS THI, saat HRMS sedang gangguan.</p>
              </>
            )}

            {config.data?.mock_mode && (
              <p className="mt-6 rounded-xl bg-gold-soft/70 p-3 text-xs text-amber-900 dark:text-amber-200" data-testid="mock-mode-note">
                <strong>Mode uji coba:</strong> HRMS produksi belum tersambung. Tombol di atas membuka simulasi SSO HRMS untuk memilih akun pegawai contoh.
              </p>
            )}
          </div>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">© YPI Tunas Harapan Ilahi · LMS internal untuk pendidik</p>
      </div>
    </div>
  );
}
