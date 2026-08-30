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
        className="h-10 px-3.5 rounded-xl border border-white/8 bg-white/4 text-zinc-300 text-sm font-medium flex items-center gap-2 transition hover:text-accent hover:border-accent/25 hover:bg-accent/5"
      >
        <i className="fa-solid fa-arrow-right-to-bracket text-xs"></i>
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

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={open}
        className={`w-10 h-10 rounded-xl border flex items-center justify-center overflow-hidden transition ${
          open
            ? "bg-accent/15 border-accent/30"
            : "bg-white/4 border-white/8 hover:border-accent/25"
        }`}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <span className="text-sm font-bold text-accent">{initial}</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-3 w-60 glass rounded-2xl overflow-hidden z-50 shadow-2xl shadow-black/50 animate-[fadeIn_.18s_ease-out]">
          <div className="px-4 py-3 border-b border-white/8">
            <p className="text-xs text-zinc-500">Connesso come</p>
            <p className="text-sm font-semibold truncate">{label}</p>
          </div>
          <button
            onClick={() => {
              setOpen(false);
              signOut();
            }}
            className="w-full text-left px-4 py-3 text-sm text-zinc-300 hover:bg-white/5 hover:text-red-400 transition flex items-center gap-2.5"
          >
            <i className="fa-solid fa-arrow-right-from-bracket text-xs"></i>
            Esci
          </button>
        </div>
      )}
    </div>
  );
}
