import { useState, useEffect } from "react";
import CollectionApp from "./CollectionApp";

const TABS = [
  { id: "salvati", label: "⭐ Salvati", desc: "Dischi scoperti dall'app" },
  { id: "mp3", label: "📁 MP3", desc: "Libreria portatile" },
  { id: "cd", label: "💽 CD", desc: "Ascolti frequenti" },
  { id: "vinile", label: "💿 Vinili", desc: "I capolavori" },
];

/**
 * Hub unificato Collezione: 4 tab pulite per organizzare i dischi.
 * Il tab attivo è salvato nella query string ?tab= per link rapidi.
 */
export default function LibraryTabs() {
  const [tab, setTab] = useState("salvati");

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (["salvati", "mp3", "cd", "vinile"].includes(t)) {
      setTab(t);
    }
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
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Collezione</h1>
        <p className="text-xs text-ink-muted">Organizzazione a criterio per formato e priorità</p>
      </div>

      {/* Bar di Navigazione Tab */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1 row-scroll" role="tablist" aria-label="Formati collezione">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => select(t.id)}
            className={`tap rounded-pill px-4 py-2 text-[14px] font-semibold transition shrink-0 flex items-center gap-1.5 ${
              tab === t.id
                ? "bg-accent text-accent-ink shadow-sm"
                : "bg-paper-card text-ink-secondary hover:text-ink"
            }`}
          >
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-6">
        <CollectionApp currentTab={tab} />
      </div>
    </div>
  );
}
