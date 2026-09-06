import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { signOut } from "../../lib/auth";

/**
 * Controllo di login.
 * - Supabase non configurato / in caricamento → non renderizza nulla
 * - sloggato → bottone "Accedi"
 * - loggato → avatar + menu "Esci"
 *
 * variant "header" (default) = compatto, per la top bar mobile.
 * variant "sidebar" = riga larga con nome, in fondo alla sidebar desktop.
 */
export default function AuthButton({ variant = "header" }) {
  const { user, loading, configured } = useAuth();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const ref = useRef(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  if (!mounted || !configured || loading) return null;

  const sidebar = variant === "sidebar";

  if (!user) {
    return (
      <button
        onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
        className={
          sidebar
            ? "tap w-full rounded bg-accent text-accent-ink text-sm font-semibold py-2.5 px-4 transition hover:bg-accent-hover"
            : "tap h-9 px-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold transition hover:bg-accent-hover"
        }
      >
        Accedi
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

  const avatar = (
    <span className="w-9 h-9 rounded-full bg-paper-sunk flex items-center justify-center overflow-hidden shrink-0">
      {avatarUrl ? (
        <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
      ) : (
        <span className="text-sm font-bold text-ink">{initial}</span>
      )}
    </span>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={open}
        className={
          sidebar
            ? "tap w-full flex items-center gap-3 rounded px-2 py-2 transition hover:bg-paper text-left"
            : "tap flex items-center rounded-full transition"
        }
      >
        {avatar}
        {sidebar && (
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-ink truncate">{label}</span>
            <span className="block text-[11px] text-ink-muted">Account</span>
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute ${
            sidebar ? "bottom-full mb-2 left-0 w-full" : "right-0 mt-2 w-56"
          } rounded bg-paper-card shadow-pop overflow-hidden z-50 animate-[fadeIn_.18s_ease-out]`}
        >
          <div className="px-4 py-3 border-b border-rule-soft">
            <p className="text-[11px] text-ink-muted">Connesso come</p>
            <p className="text-sm font-semibold truncate text-ink">{label}</p>
          </div>
          <a
            href="/profilo"
            className="block px-4 py-3 text-sm text-ink-body hover:bg-paper transition"
            onClick={() => setOpen(false)}
          >
            Profilo
          </a>
          <button
            onClick={() => {
              setOpen(false);
              signOut();
            }}
            className="w-full text-left px-4 py-3 text-sm text-ink-body hover:bg-paper hover:text-accent-text transition"
          >
            Esci
          </button>
        </div>
      )}
    </div>
  );
}
