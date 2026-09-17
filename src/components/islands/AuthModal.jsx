import { useEffect, useState } from "react";
import { signInWithGoogle } from "../../lib/auth";

/**
 * Modale di login. Presentazionale: viene aperto/chiuso da AuthBridge.
 * Per ora solo Google (Apple in uno step successivo dedicato).
 */
export default function AuthModal({ open, onClose, reason }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onEscape(e) {
      if (e.key === "Escape") onClose?.();
    }
    if (open) document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [open, onClose]);

  if (!open) return null;

  async function google() {
    setBusy(true);
    try {
      await signInWithGoogle(); // redirect full-page verso Google
    } catch {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-scrim/50 px-0 sm:px-4"
      onClick={onClose}
    >
      <div
        className="bg-paper w-full sm:max-w-sm rounded-t sm:rounded p-6 sm:p-7 flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Accedi a FUORITRACCIA</h2>
            <p className="text-sm text-ink-secondary mt-1">
              {reason ||
                "Ti serve un account solo per salvare i tuoi album. La scoperta resta libera per tutti."}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Chiudi"
            className="p-1.5 -mr-1.5 -mt-1.5 text-ink-muted hover:text-ink transition shrink-0"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <button
          onClick={google}
          disabled={busy}
          className="flex items-center justify-center gap-3 w-full bg-ink text-paper font-semibold text-sm px-4 py-3 rounded transition hover:bg-ink-body disabled:opacity-60"
        >
          {busy ? (
            <i className="fa-solid fa-circle-notch fa-spin"></i>
          ) : (
            <i className="fa-brands fa-google"></i>
          )}
          Continua con Google
        </button>

        <p className="text-[11px] text-ink-muted leading-relaxed text-center">
          Accedendo accetti che i tuoi album salvati siano associati al tuo
          account. Puoi uscire in qualsiasi momento.
        </p>
      </div>
    </div>
  );
}
