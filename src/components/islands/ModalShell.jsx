import { useEffect } from "react";

/**
 * Finestra modale comune (stessa grammatica di AuthModal): da basso su mobile,
 * centrata da desktop. Si chiude con Esc o toccando fuori.
 */
export default function ModalShell({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onEsc = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-scrim/50 px-0 sm:px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`bg-paper w-full ${wide ? "sm:max-w-xl" : "sm:max-w-lg"} max-h-[92vh] overflow-y-auto rounded-t sm:rounded p-5 sm:p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Chiudi"
            className="tap p-1.5 -mr-1.5 -mt-1.5 text-ink-muted hover:text-ink transition shrink-0 text-xl leading-none"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
