import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, ShieldAlert } from "lucide-react";
import { apiPost } from "@/lib/api";
import { beginSession } from "@/lib/session";
import { errMsg } from "@/lib/format";
import { GlassCard, btnPrimary } from "@/components/common";
import type { User } from "@/lib/types";

/** Landing route after Emergent Google sign-in: /auth/google#session_id=... */
export default function AuthGoogle() {
  const sent = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const match = window.location.hash.match(/session_id=([^&]+)/);
    if (!match) {
      setError("Sesi Google tidak ditemukan. Silakan ulangi login.");
      return;
    }
    apiPost<User>("/auth/google/session", { session_id: decodeURIComponent(match[1]) })
      .then(() => {
        window.history.replaceState(null, "", window.location.pathname);
        beginSession();
        window.location.replace("/dashboard");
      })
      .catch((e) => setError(errMsg(e, "Login Google gagal, silakan ulangi.")));
  }, []);

  return (
    <div className="mesh-bg grid min-h-screen place-items-center px-4">
      <GlassCard className="w-full max-w-md p-8" data-testid="google-auth-card">
        {error ? (
          <>
            <ShieldAlert className="size-8 text-rose-600" />
            <h1 className="mt-4 text-xl font-bold">Tidak dapat masuk</h1>
            <p className="mt-2 text-sm text-muted-foreground" data-testid="google-auth-error">{error}</p>
            <Link to="/login" className={`${btnPrimary} mt-6`} data-testid="google-auth-back-link">Kembali ke login</Link>
          </>
        ) : (
          <div className="flex items-center gap-3 text-sm font-semibold" data-testid="google-auth-loading">
            <Loader2 className="size-5 animate-spin text-brand" /> Memverifikasi akun Google admin…
          </div>
        )}
      </GlassCard>
    </div>
  );
}
