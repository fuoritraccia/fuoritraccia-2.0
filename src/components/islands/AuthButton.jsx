import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { signOut } from "../../lib/auth";

/**
 * Controllo di login nell'header.
 * - Supabase non configurato / in caricamento → non renderizza nulla
 * - sloggato → bottone "Accedi" (apre il modale via evento globale)
 * - loggato → avatar con iniziale + menu "Esci"
 */
export default function AuthButton() {
  const { user, loading, configured } = useAuth();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const ref = useRef(null);

  // Il primo render client deve coincidere con l'HTML del server (nessuno stato
  // di auth ancora risolto) per non rompere l'hydration dell'isola.
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  if (!mounted || !configured || loading) return null;

  if (!user) {
    return (
      <button
        onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
        className="h-9 px-[18px] border border-ink bg-paper text-ink text-[12.5px] font-semibold uppercase tracking-[0.06em] flex items-center gap-2 transition hover:bg-paper-card"
      >
        Accedi <span aria-hidden="true">→</span>
      </button>
    );
  }

  const label =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    "Account";
  const initial = (label[0] || "?").toUpperCase();
  const avatarUrl = user.user_metadata?.avatar_url;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={open}
        className={`w-9 h-9 border border-ink flex items-center justify-center overflow-hidden transition ${
          open ? "bg-accent text-accent-ink" : "bg-paper hover:bg-paper-card"
        }`}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <span className="text-sm font-bold">{initial}</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-3 w-60 bg-paper-card border border-ink shadow-card overflow-hidden z-50 animate-[fadeIn_.18s_ease-out]">
          <div className="px-4 py-3 border-b border-rule-soft">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">Connesso come</p>
            <p className="text-sm font-semibold truncate">{label}</p>
          </div>
          <button
            onClick={() => {
              setOpen(false);
              signOut();
            }}
            className="w-full text-left px-4 py-3 text-sm text-ink-body hover:bg-paper hover:text-accent-text transition flex items-center gap-2.5"
          >
            <span aria-hidden="true">←</span>
            Esci
          </button>
        </div>
      )}
    </div>
  );
}
