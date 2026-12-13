import { useState, useEffect } from "react";
import CollectionApp from "./CollectionApp";
import CollectionAddFlow from "./CollectionAddFlow";
import { useAuth } from "../../hooks/useAuth";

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
// formato proposto di default nella finestra "Aggiungi", in base al tab aperto
const TAB_TO_FORMAT = { salvati: "vinile", vinile: "vinile", cd: "cd", mp3: "digitale" };

export default function LibraryTabs() {
  const [tab, setTab] = useState("salvati");
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);

  // Sloggato: il "+" apre il login invece della finestra.
  function openAdd() {
    if (!user) {
      window.dispatchEvent(new CustomEvent("ft:auth-required"));
      return;
    }
    setAdding(true);
  }

  // Altri pezzi della pagina (es. "Aggiungi il primo") chiedono di aprirla così.
  useEffect(() => {
    window.addEventListener("ft:library-add", openAdd);
    return () => window.removeEventListener("ft:library-add", openAdd);
  }); // senza dipendenze: openAdd deve vedere sempre l'utente aggiornato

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
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Collezione</h1>
          <p className="text-xs text-ink-muted mt-1">Organizzazione a criterio per formato e priorità</p>
        </div>
        <button
          onClick={openAdd}
          className="tap shrink-0 text-[13px] font-semibold rounded-pill bg-accent text-accent-ink px-4 py-2 transition hover:bg-accent-hover"
        >
          + Aggiungi
        </button>
      </div>

      {adding && (
        <CollectionAddFlow defaultFormat={TAB_TO_FORMAT[tab] || "vinile"} onClose={() => setAdding(false)} />
      )}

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
