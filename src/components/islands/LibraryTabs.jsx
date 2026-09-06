import { useState, useEffect } from "react";
import LibraryApp from "./LibraryApp";
import CollectionApp from "./CollectionApp";

const TABS = [
  { id: "preferiti", label: "Preferiti" },
  { id: "collezione", label: "Collezione" },
];

/**
 * Guscio della Libreria: due tab affiancati. I dati restano separati —
 * "Preferiti" è localStorage (LibraryApp), "Collezione" è Supabase
 * (CollectionApp). Il tab attivo è in ?tab= per essere linkabile.
 */
export default function LibraryTabs() {
  const [tab, setTab] = useState("preferiti");

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "collezione" || t === "preferiti") setTab(t);
  }, []);

  function select(id) {
    setTab(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", id);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* noop */
    }
  }

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Libreria</h1>

      <div className="mt-4 flex gap-2" role="tablist" aria-label="Sezioni della libreria">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => select(t.id)}
            className={`tap rounded-pill px-4 py-2 text-[14px] font-semibold transition ${
              tab === t.id
                ? "bg-accent text-accent-ink"
                : "bg-paper-card text-ink-secondary hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "preferiti" ? <LibraryApp /> : <CollectionApp />}
      </div>
    </div>
  );
}
