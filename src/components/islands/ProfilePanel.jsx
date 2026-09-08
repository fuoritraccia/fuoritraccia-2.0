import { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { signInWithGoogle, signOut } from "../../lib/auth";
import SettingsPanel from "./SettingsPanel";

export default function ProfilePanel() {
  const { user, loading, configured } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const label =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email ||
    "Account";
  const avatarUrl = user?.user_metadata?.avatar_url;
  const initial = (label[0] || "?").toUpperCase();

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Profilo</h1>

      {/* Account */}
      <section className="mt-6 rounded bg-paper-card p-5">
        {!mounted || loading ? (
          <div
            className="flex items-center gap-4"
            aria-live="polite"
            aria-busy="true"
            aria-label="Carico l'account"
          >
            <div className="skeleton w-14 h-14 rounded-full shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="skeleton h-4 w-40 max-w-full rounded-pill" />
              <div
                className="skeleton h-3 w-56 max-w-full rounded-pill mt-2.5"
                style={{ "--sk-delay": "0.12s" }}
              />
            </div>
          </div>
        ) : !configured ? (
          <p className="text-sm text-ink-secondary max-w-prose">
            Il login non è configurato su questo ambiente. La scoperta funziona lo stesso;
            per salvare i preferiti e la collezione servono le variabili{" "}
            <code className="text-accent-text">PUBLIC_SUPABASE_*</code>.
          </p>
        ) : user ? (
          <div className="flex items-center gap-4">
            <span className="w-14 h-14 rounded-full bg-paper-sunk flex items-center justify-center overflow-hidden shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xl font-bold text-ink">{initial}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-ink truncate">{label}</p>
              <button
                onClick={() => signOut()}
                className="tap text-[13px] font-medium text-ink-muted hover:text-accent-text mt-0.5"
              >
                Esci
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-ink-secondary max-w-prose">
              Accedi per salvare i tuoi preferiti e tenere la collezione dei dischi che possiedi.
              La scoperta resta libera per tutti.
            </p>
            <button
              onClick={() => signInWithGoogle()}
              className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-5 py-2.5 shrink-0"
            >
              Accedi con Google
            </button>
          </div>
        )}
      </section>

      <div className="mt-8">
        <SettingsPanel />
      </div>
    </div>
  );
}
