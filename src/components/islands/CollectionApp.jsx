import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { listItems, deleteItem, decadeOf } from "../../lib/collection";
import { getProfile } from "../../lib/profile";
import CollectionItemForm from "./CollectionItemForm";
import CollectionAddFlow from "./CollectionAddFlow";
import CollectionImport from "./CollectionImport";
import CollectionSync from "./CollectionSync";

/** Attesa della collezione: stessa griglia, stesse proporzioni dei dischi veri. */
function CollectionSkeleton({ label = "Carico la collezione" }) {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} style={{ "--sk-delay": `${(i % 4) * 0.14}s` }}>
          <div className="skeleton aspect-square w-full rounded" />
          <div className="skeleton h-3.5 w-3/4 rounded-pill mt-2.5" />
          <div className="skeleton h-3 w-1/2 rounded-pill mt-2" />
          <div className="skeleton h-2.5 w-2/5 rounded-pill mt-2" />
        </div>
      ))}
    </div>
  );
}

export default function CollectionApp() {
  const { user, loading, configured } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [items, setItems] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState("");

  const [q, setQ] = useState("");
  const [fFormat, setFFormat] = useState("");
  const [fArtist, setFArtist] = useState("");
  const [fDecade, setFDecade] = useState("");

  const [editing, setEditing] = useState(null); // item da modificare | null
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [discogsUser, setDiscogsUser] = useState(null);

  async function reload() {
    if (!user) return;
    setDataLoading(true);
    setError("");
    try {
      setItems(await listItems());
    } catch (err) {
      setError(err.message || "Impossibile caricare la collezione.");
    } finally {
      setDataLoading(false);
    }
  }

  useEffect(() => {
    if (user) {
      reload();
      getProfile()
        .then((p) => setDiscogsUser(p?.discogs_username || null))
        .catch(() => {});
    } else {
      setItems([]);
      setDiscogsUser(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const artists = useMemo(
    () => [...new Set(items.map((i) => i.artist).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [items]
  );
  const decades = useMemo(
    () => [...new Set(items.map((i) => decadeOf(i.original_year)).filter(Boolean))].sort(),
    [items]
  );
  const formats = useMemo(
    () => [...new Set(items.map((i) => i.format).filter(Boolean))].sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => {
      if (fFormat && i.format !== fFormat) return false;
      if (fArtist && i.artist !== fArtist) return false;
      if (fDecade && decadeOf(i.original_year) !== fDecade) return false;
      if (needle) {
        const hay = [i.title, i.artist, i.label, i.catalog_number, i.notes, i.edition_desc]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [items, q, fFormat, fArtist, fDecade]);

  async function handleDelete(item) {
    if (!window.confirm(`Rimuovere "${item.title}" di ${item.artist} dalla collezione?`)) return;
    try {
      await deleteItem(item.id);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (err) {
      alert(err.message || "Eliminazione non riuscita.");
    }
  }

  function onSaved(saved, wasEditing) {
    setItems((prev) =>
      wasEditing ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]
    );
  }

  // --- Gate ---
  if (!mounted || loading) {
    return <CollectionSkeleton />;
  }

  if (!configured) {
    return (
      <p className="text-ink-secondary text-sm max-w-prose">
        Il login non è ancora configurato su questo ambiente. Imposta le variabili
        <code className="mx-1 text-accent-text">PUBLIC_SUPABASE_*</code> per attivare la Collezione.
      </p>
    );
  }

  if (!user) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
        <p className="text-ink font-semibold">La tua Collezione è privata</p>
        <p className="text-sm text-ink-muted mt-1.5">
          L'archivio dei dischi che possiedi fisicamente. Serve un account per crearla e consultarla.
        </p>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
          className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2.5"
        >
          Accedi per continuare
        </button>
      </div>
    );
  }

  // --- Utente loggato ---
  const chip =
    "rounded-pill bg-paper-sunk text-base px-3.5 py-1 focus:outline-none";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <p className="text-[13px] font-mono uppercase tracking-meta text-ink-muted">
          {items.length} {items.length === 1 ? "disco" : "dischi"}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              discogsUser ? setSyncing(true) : (window.location.href = "/profilo#discogs")
            }
            title={discogsUser ? `Collezione Discogs: ${discogsUser}` : "Collega Discogs nel Profilo"}
            className="tap text-[13px] font-medium rounded-pill bg-paper-sunk hover:text-accent-text px-3.5 py-2 transition"
          >
            Sincronizza da Discogs
          </button>
          <button
            onClick={() => setImporting(true)}
            className="tap text-[13px] font-medium rounded-pill bg-paper-sunk hover:text-accent-text px-3.5 py-2 transition"
          >
            Importa da Excel
          </button>
          <button
            onClick={() => setAdding(true)}
            className="tap text-[13px] font-semibold rounded-pill bg-accent text-accent-ink px-3.5 py-2 transition hover:bg-accent-hover"
          >
            Aggiungi disco
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca per titolo, artista, etichetta, catalogo…"
          className="flex-1 min-w-[220px] rounded-pill bg-paper-sunk px-4 py-2 focus:outline-none"
        />
        <select value={fFormat} onChange={(e) => setFFormat(e.target.value)} className={chip}>
          <option value="">Tutti i formati</option>
          {formats.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <select value={fArtist} onChange={(e) => setFArtist(e.target.value)} className={`${chip} max-w-[180px]`}>
          <option value="">Tutti gli artisti</option>
          {artists.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <select value={fDecade} onChange={(e) => setFDecade(e.target.value)} className={chip}>
          <option value="">Tutti i decenni</option>
          {decades.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        {(q || fFormat || fArtist || fDecade) && (
          <button
            onClick={() => {
              setQ("");
              setFFormat("");
              setFArtist("");
              setFDecade("");
            }}
            className="text-[13px] text-ink-muted hover:text-ink px-2"
          >
            Azzera
          </button>
        )}
      </div>

      {error && <p className="text-sm text-accent-text mb-4">{error}</p>}
      {dataLoading && <CollectionSkeleton />}

      {!dataLoading && items.length === 0 && (
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
          <p className="text-ink font-semibold">La tua collezione è vuota</p>
          <div className="mt-3 flex justify-center gap-4 text-[13px] font-semibold text-accent-text">
            <button onClick={() => setAdding(true)} className="hover:underline">Aggiungi il primo disco</button>
            <button onClick={() => setImporting(true)} className="hover:underline">Importa da Excel</button>
          </div>
        </div>
      )}

      {!dataLoading && items.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-ink-muted">Nessun disco corrisponde ai filtri.</p>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {filtered.map((i) => (
            <div key={i.id} className="group relative">
              <div className="relative aspect-square rounded overflow-hidden bg-paper-deep">
                {i.cover_url ? (
                  <img src={i.cover_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center px-3 text-center font-mono text-[10px] uppercase tracking-meta text-ink-muted">
                    {i.title}
                  </span>
                )}
                <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                  <button
                    onClick={() => setEditing(i)}
                    aria-label="Modifica"
                    className="w-8 h-8 rounded-full bg-paper/90 text-ink-muted hover:text-ink flex items-center justify-center text-xs"
                  >
                    <i className="fa-solid fa-pen" />
                  </button>
                  <button
                    onClick={() => handleDelete(i)}
                    aria-label="Elimina"
                    className="w-8 h-8 rounded-full bg-paper/90 text-ink-muted hover:text-accent-text flex items-center justify-center text-xs"
                  >
                    <i className="fa-solid fa-trash" />
                  </button>
                </div>
              </div>
              <p className="text-card-title text-ink truncate mt-2.5">{i.title}</p>
              <p className="text-[13px] text-ink-muted truncate mt-0.5">{i.artist}</p>
              <p className="text-[11px] font-mono text-ink-muted mt-1 truncate">
                {[i.original_year, i.format, i.media_condition].filter(Boolean).join(" · ")}
              </p>
            </div>
          ))}
        </div>
      )}

      {adding && <CollectionAddFlow onClose={() => setAdding(false)} onSaved={onSaved} />}
      {editing && (
        <CollectionItemForm item={editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      )}
      {importing && <CollectionImport onClose={() => setImporting(false)} onImported={reload} />}
      {syncing && discogsUser && (
        <CollectionSync username={discogsUser} onClose={() => setSyncing(false)} onDone={reload} />
      )}
    </div>
  );
}
