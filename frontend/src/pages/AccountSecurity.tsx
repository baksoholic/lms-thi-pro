import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, EyeOff, KeyRound, Link2Off, Loader2, ShieldCheck } from "lucide-react";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { toast } from "sonner";
import { GlassCard, PageHeader, btnGhost, btnPrimary, inputCls } from "@/components/common";
import { useMe } from "@/hooks/useMe";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errMsg, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AuthConfig } from "@/lib/types";

const GOOGLE_MSG: Record<string, { ok: boolean; text: string }> = {
  linked: { ok: true, text: "Akun Google berhasil diverifikasi dan ditautkan ke profil Anda." },
  cancelled: { ok: false, text: "Proses verifikasi Google dibatalkan." },
  failed: { ok: false, text: "Gagal memverifikasi akun Google. Silakan coba lagi." },
  unverified: { ok: false, text: "Email Google Anda belum berstatus terverifikasi oleh Google." },
  conflict: { ok: false, text: "Akun Google tersebut sudah tertaut ke pengguna lain di LMS." },
  unconfigured: { ok: false, text: "Google OAuth belum dikonfigurasi oleh Super Admin di menu Integrasi." },
};

export default function AccountSecurity() {
  const me = useMe();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: cfg } = useQuery({ queryKey: ["auth-config"], queryFn: () => apiGet<AuthConfig>("/auth/config") });

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);

  const googleStatus = params.get("google");
  useEffect(() => {
    if (!googleStatus) return;
    const msg = GOOGLE_MSG[googleStatus];
    if (msg) {
      if (msg.ok) toast.success(msg.text);
      else toast.error(msg.text);
    }
    qc.invalidateQueries({ queryKey: ["me"] });
    params.delete("google");
    setParams(params, { replace: true });
  }, [googleStatus, params, setParams, qc]);

  const changePw = useMutation({
    mutationFn: () => apiPost<{ ok: boolean; message: string }>("/auth/change-password", {
      current_password: currentPassword,
      new_password: newPassword,
    }),
    onSuccess: (res) => {
      toast.success(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengubah kata sandi")),
  });

  const unlinkGoogle = useMutation({
    mutationFn: () => apiDelete<{ ok: boolean }>("/auth/google/link"),
    onSuccess: () => {
      toast.success("Tautan akun Google dilepas");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal melepas tautan Google")),
  });

  const pwValid =
    newPassword.length >= 8 &&
    newPassword === confirmPassword &&
    (!me.has_password || currentPassword.length > 0) &&
    !changePw.isPending;

  return (
    <>
      <PageHeader
        overline="Akun Saya"
        title="Keamanan Akun"
        subtitle="Atur kata sandi untuk login langsung serta verifikasi akun Google agar bisa masuk dengan Google (selaras dengan akun HRMS)."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Password Card */}
        <GlassCard className="p-5 sm:p-6" data-testid="account-password-card">
          <p className="overline flex items-center gap-1.5">
            <KeyRound className="size-3.5" /> Kata Sandi
          </p>
          <h2 className="mt-1 text-lg font-bold">{me.has_password ? "Ganti Kata Sandi" : "Buat Kata Sandi"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {me.has_password
              ? "Perbarui kata sandi akun Anda secara berkala. Minimal 8 karakter."
              : "Akun Anda belum memiliki kata sandi lokal. Buat kata sandi agar bisa masuk lewat email & kata sandi."}
          </p>

          <form
            className="mt-5 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              changePw.mutate();
            }}
          >
            {me.has_password && (
              <div>
                <label htmlFor="cur-pw" className="text-xs font-semibold">Kata Sandi Saat Ini</label>
                <input
                  id="cur-pw"
                  type={showPw ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={cn(inputCls, "mt-1")}
                  data-testid="account-current-password"
                />
              </div>
            )}
            <div>
              <label htmlFor="new-pw" className="text-xs font-semibold">Kata Sandi Baru (min. 8 karakter)</label>
              <div className="relative mt-1">
                <input
                  id="new-pw"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={cn(inputCls, "pr-10")}
                  data-testid="account-new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  className="absolute inset-y-0 right-2 grid place-items-center text-muted-foreground hover:text-foreground"
                >
                  {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="conf-pw" className="text-xs font-semibold">Konfirmasi Kata Sandi Baru</label>
              <input
                id="conf-pw"
                type={showPw ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={cn(inputCls, "mt-1")}
                data-testid="account-confirm-password"
              />
              {confirmPassword && newPassword !== confirmPassword && (
                <p className="mt-1 text-xs text-rose-600">Konfirmasi kata sandi tidak cocok.</p>
              )}
            </div>
            <button type="submit" disabled={!pwValid} className={btnPrimary} data-testid="account-save-password-btn">
              {changePw.isPending ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
              Simpan Kata Sandi
            </button>
          </form>
        </GlassCard>

        {/* Google Account Verification Card */}
        <GlassCard className="p-5 sm:p-6" data-testid="account-google-card">
          <p className="overline flex items-center gap-1.5">
            <SiGoogle size={12} /> Verifikasi Google
          </p>
          <h2 className="mt-1 text-lg font-bold">Akun Google Terverifikasi</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tautkan dan verifikasi akun Google Anda (email yang sama dengan HRMS/LMS) untuk mengaktifkan tombol <strong>Masuk dengan Google</strong>.
          </p>

          <div className="mt-5 rounded-2xl border border-border bg-white/40 p-4 dark:bg-white/5">
            <p className="text-xs text-muted-foreground">Email utama akun LMS/HRMS:</p>
            <p className="mt-0.5 font-mono text-sm font-semibold">{me.email}</p>

            {me.google_verified_at && me.google_email ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200">
                <div>
                  <p className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" /> Terverifikasi: {me.google_email}
                  </p>
                  <p className="mt-0.5 opacity-80">Diverifikasi pada {fmtDate(me.google_verified_at, true)}</p>
                </div>
                <button
                  type="button"
                  disabled={unlinkGoogle.isPending}
                  onClick={() => unlinkGoogle.mutate()}
                  className={cn(btnGhost, "px-2.5 py-1.5 text-xs")}
                  data-testid="account-google-unlink-btn"
                >
                  <Link2Off className="size-3.5" /> Lepas
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">Belum ada akun Google yang diverifikasi.</p>
            )}
          </div>

          <div className="mt-5">
            {cfg?.google_login_enabled ? (
              <a href="/api/auth/google/link" className={btnPrimary} data-testid="account-google-link-btn">
                <SiGoogle size={15} />
                {me.google_verified_at ? "Verifikasi Ulang / Ganti Akun Google" : "Verifikasi Akun Google"}
              </a>
            ) : (
              <p className="rounded-xl bg-gold-soft/70 p-3 text-xs text-amber-900 dark:text-amber-200">
                Google OAuth belum dikonfigurasi oleh Super Admin di menu Integrasi (<code>GOOGLE_OAUTH_CLIENT_ID</code> &amp; <code>GOOGLE_OAUTH_CLIENT_SECRET</code>).
              </p>
            )}
          </div>
        </GlassCard>
      </div>
    </>
  );
}
