import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ShieldCheck, ArrowRight, Sparkles, AlertTriangle, BookOpenCheck, Award, Video, Eye, EyeOff, Loader2, KeyRound } from "lucide-react";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { ThemeToggle, inputCls } from "@/components/common";
import { Brand } from "@/components/layout/AppShell";
import { useBranding } from "@/hooks/useBranding";
import { useMeQuery } from "@/hooks/useMe";
import { apiGet, apiPost } from "@/lib/api";
import { beginSession } from "@/lib/session";
import { errMsg } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AuthConfig, User } from "@/lib/types";

const HERO = "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1400&q=70";

const ERRORS: Record<string, string> = {
  state: "Sesi login kedaluwarsa atau tidak valid (validasi keamanan gagal). Silakan ulangi.",
  token: "Token dari HRMS THI tidak dapat diverifikasi. Silakan ulangi atau hubungi tim IT.",
  inactive: "Akun pegawai Anda berstatus tidak aktif di HRMS THI sehingga akses LMS ditolak.",
  unconfigured: "SSO HRMS THI belum dikonfigurasi oleh Super Admin. Silakan masuk dengan email & kata sandi atau hubungi tim IT.",
  google_unconfigured: "Login Google belum dikonfigurasi oleh Super Admin di menu Integrasi.",
  google_cancelled: "Login dengan Google dibatalkan.",
  google_failed: "Gagal memverifikasi sesi Google. Silakan coba lagi.",
  google_unverified: "Email Google Anda belum terverifikasi.",
  google_not_found: "Akun Google tersebut belum terdaftar di LMS/HRMS THI.",
};

export default function Login() {
  const [params] = useSearchParams();
  const me = useMeQuery();
  const { data: branding } = useBranding();
  const config = useQuery({ queryKey: ["auth-config"], queryFn: () => apiGet<AuthConfig>("/auth/config") });
  const error = params.get("error");

  const appName = branding?.app_name || "THI Learning Ecosystem";
  const institutionName = branding?.institution_name || "YPI Tunas Harapan Ilahi";
  const nameWords = appName.trim().split(/\s+/);
  const lastWord = nameWords.length > 1 ? nameWords[nameWords.length - 1] : "";
  const leadingWords = nameWords.length > 1 ? nameWords.slice(0, -1).join(" ") : appName;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);

  const login = useMutation({
    mutationFn: () => apiPost<User>("/auth/login", { email, password }),
    onSuccess: () => {
      beginSession();
      window.location.replace("/dashboard");
    },
  });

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
                <Sparkles className="size-3.5 text-amber-300" /> {institutionName}
              </span>
              <h1 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight">
                {leadingWords}
                {lastWord && (
                  <>
                    <br />
                    <span className="text-amber-300">{lastWord}</span>
                  </>
                )}
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-emerald-50/90">
                Ruang tumbuh profesional bagi seluruh pendidik TKIT, SDIT, SMPIT, dan SMAIT — belajar, berbagi, dan meneladani.
              </p>
              <div className="mt-8 grid gap-3">
                {[
                  { icon: Video, t: "Materi video per modul & pertemuan" },
                  { icon: BookOpenCheck, t: "Tugas, kuis, dan umpan balik fasilitator" },
                  { icon: Award, t: "Tes kelulusan, pelatihan offline & sertifikat digital" },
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
            <p className="overline">Portal Guru, Admin &amp; Super Admin</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">Assalamu'alaikum</h2>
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
              aria-disabled={config.data ? !config.data.hrms_ready : undefined}
              onClick={(e) => {
                if (config.data && !config.data.hrms_ready) {
                  e.preventDefault();
                }
              }}
              className={cn(
                "group mt-7 flex h-14 items-center justify-between rounded-2xl bg-gradient-to-r from-[#005929] to-[#107c41] px-5 text-white shadow-[0_10px_30px_rgba(0,89,41,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                config.data && !config.data.hrms_ready
                  ? "cursor-not-allowed opacity-60"
                  : "hover:-translate-y-0.5 active:scale-[0.98]",
              )}
            >
              <span className="flex items-center gap-3 font-semibold">
                <ShieldCheck className="size-5 text-amber-300" /> Masuk dengan Akun HRMS THI
              </span>
              <ArrowRight className="size-5 transition-transform duration-150 group-hover:translate-x-1" />
            </a>
            <p className="mt-2 text-xs text-muted-foreground">
              {config.data && !config.data.hrms_ready ? (
                <span className="text-amber-700 dark:text-amber-300">
                  SSO HRMS belum dikonfigurasi. Gunakan login email &amp; kata sandi di bawah atau hubungi Super Admin.
                </span>
              ) : (
                <>
                  SSO aman melalui <span className="font-mono">{config.data?.hrms_url.replace("https://", "") || "hrms.thi.web.id"}</span>
                </>
              )}
            </p>

            {config.data?.google_login_enabled && (
              <a
                href="/api/auth/google/login"
                data-testid="google-login-button"
                className="mt-3 flex h-11 items-center justify-center gap-2.5 rounded-2xl border border-border bg-white/70 text-sm font-semibold transition-colors duration-150 hover:bg-white active:scale-[0.98] dark:bg-white/5 dark:hover:bg-white/10"
              >
                <SiGoogle size={15} /> Masuk dengan Google (Akun HRMS/LMS)
              </a>
            )}

            <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
              <div className="h-px flex-1 bg-border" /> masuk dengan email &amp; kata sandi <div className="h-px flex-1 bg-border" />
            </div>

            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                login.mutate();
              }}
              data-testid="password-login-form"
            >
              <div>
                <label htmlFor="login-email" className="text-xs font-semibold">Email</label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@domain.sch.id"
                  className={cn(inputCls, "mt-1")}
                  data-testid="login-email-input"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="text-xs font-semibold">Kata Sandi</label>
                <div className="relative mt-1">
                  <input
                    id="login-password"
                    type={showPw ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className={cn(inputCls, "pr-10")}
                    data-testid="login-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute inset-y-0 right-2 grid place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              {login.isError && (
                <p className="rounded-xl border border-rose-300/60 bg-rose-50/80 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200" data-testid="login-password-error">
                  {errMsg(login.error, "Email atau kata sandi salah")}
                </p>
              )}
              <button
                type="submit"
                disabled={login.isPending}
                data-testid="password-login-button"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-white/70 text-sm font-semibold transition-colors duration-150 hover:bg-white active:scale-[0.98] disabled:opacity-60 dark:bg-white/5 dark:hover:bg-white/10"
              >
                {login.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4 text-brand" />}
                Masuk
              </button>
            </form>
          </div>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">© {institutionName} · {appName}</p>
      </div>
    </div>
  );
}
