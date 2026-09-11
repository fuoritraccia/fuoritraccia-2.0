import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { consumePendingAction } from "../../lib/auth";
import { addFavorite } from "../../lib/library";
import AuthModal from "./AuthModal";

/**
 * Isola montata una volta sola in BaseLayout.
 * - possiede il modale di login (aperto dall'evento `ft:auth-required`)
 * - dopo il login riesegue l'azione che l'utente aveva iniziato
 *   (salvata in localStorage prima del redirect OAuth) e mostra un toast
 */
export default function AuthBridge() {
  const { user } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const lastUserId = useRef(user?.id ?? null);

  // Apertura modale su richiesta di una qualunque isola
  useEffect(() => {
    function onAuthRequired() {
      setModalOpen(true);
    }
    window.addEventListener("ft:auth-required", onAuthRequired);
    return () => window.removeEventListener("ft:auth-required", onAuthRequired);
  }, []);

  // Ripresa dell'azione in sospeso quando l'utente risulta loggato
  useEffect(() => {
    if (!user) {
      lastUserId.current = null;
      return;
    }
    // chiudi il modale se era aperto
    setModalOpen(false);

    const pending = consumePendingAction();
    if (!pending) {
      lastUserId.current = user.id;
      return;
    }

    if (pending.type === "save-favorite" && pending.payload) {
      // La scrittura ora è di rete (tabella `favorites`): il toast arriva a
      // cose fatte, e se fallisce lo diciamo invece di far finta di sì.
      // `ft:favorite-changed` lo emette addFavorite.
      addFavorite(pending.payload)
        .then(() => showToast(`"${pending.payload.title}" aggiunto ai preferiti`))
        .catch((err) =>
          showToast(err?.message || "Non sono riuscito a salvare l'album.")
        );
    }
    lastUserId.current = user.id;
  }, [user]);

  function showToast(message) {
    setToast(message);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(null), 4000);
  }

  return (
    <>
      <AuthModal open={modalOpen} onClose={() => setModalOpen(false)} />
      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 z-[80] bottom-[calc(var(--bottom-nav-h,72px)+var(--bottom-nav-raise,16px)+12px)] lg:bottom-6 bg-ink text-paper rounded-pill px-5 py-3 text-sm font-medium shadow-pop flex items-center gap-2.5 animate-[fadeIn_.2s_ease-out]">
          <i className="fa-solid fa-check text-accent-ink"></i>
          {toast}
        </div>
      )}
    </>
  );
}
