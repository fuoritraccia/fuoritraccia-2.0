import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { listItems, deleteItem, decadeOf } from "../../lib/collection";
import { getProfile } from "../../lib/profile";
import CollectionItemForm from "./CollectionItemForm";
import CollectionAddFlow from "./CollectionAddFlow";
import CollectionImport from "./CollectionImport";
import CollectionSync from "./CollectionSync";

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
      getProfile().then((p) => setDiscogsUser(p?.discogs_username || null)).catch(() => {});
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

  // --- Rendering condizionale (gate) ---

  const shell = "max-w-6xl mx-auto px-6 pb-16 pt-6 sm:pt-10";

  if (!mounted || loading) {
    return <div className={shell}><p className="text-zinc-500 text-sm">Caricamento…</p></div>;
  }

  if (!configured) {
    return (
      <div className={shell}>
        <h1 className="text-2xl sm:text-3xl font-extrabold mb-2">Collezione</h1>
        <p className="text-zinc-400 text-sm">
          Il login non è ancora configurato su questo ambiente. Imposta le variabili
          <code className="mx-1 text-accent">PUBLIC_SUPABASE_*</code> per attivare la Collezione.
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={shell}>
        <div className="max-w-md mx-auto text-center py-16">
          <span className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/25 flex items-center justify-center text-accent text-2xl mx-auto mb-5">
            <i className="fa-solid fa-record-vinyl"></i>
          </span>
          <h1 className="text-2xl font-extrabold mb-2">La tua Collezione</h1>
          <p className="text-sm text-zinc-400 mb-6">
            L'archivio dei dischi che possiedi fisicamente. Serve un account per
            crearla e consultarla — non è pubblica.
          </p>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
            className="bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-3 rounded-xl transition"
          >
            Accedi per continuare
          </button>
        </div>
      </div>
    );
  }

  // --- Utente loggato ---

  return (
    <div className={shell}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">La tua Collezione</h1>
          <p className="text-xs font-mono text-zinc-500 mt-1">
            {items.length} {items.length === 1 ? "disco" : "dischi"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              discogsUser
                ? setSyncing(true)
                : (window.location.href = "/impostazioni#discogs")
            }
            title={discogsUser ? `Collezione Discogs: ${discogsUser}` : "Collega Discogs nelle Impostazioni"}
            className="tap text-sm font-medium bg-white/5 border border-white/10 hover:border-accent/30 hover:text-accent rounded-lg px-3.5 py-2 transition flex items-center gap-2"
          >
            <i className="fa-solid fa-rotate text-xs"></i> Sincronizza da Discogs
          </button>
          <button
            onClick={() => setImporting(true)}
            className="tap text-sm font-medium bg-white/5 border border-white/10 hover:border-accent/30 hover:text-accent rounded-lg px-3.5 py-2 transition flex items-center gap-2"
          >
            <i className="fa-solid fa-file-import text-xs"></i> Importa
          </button>
          <button
            onClick={() => setAdding(true)}
            className="tap text-sm font-semibold bg-accent hover:bg-accent-hover text-ink rounded-lg px-3.5 py-2 transition flex items-center gap-2"
          >
            <i className="fa-solid fa-plus text-xs"></i> Aggiungi disco
          </button>
        </div>
      </div>

      {/* Ricerca + filtri */}
      <div className="flex flex-wrap gap-2 mb-6">
        <div className="relative flex-1 min-w-[220px]">
          <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-xs"></i>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cerca per titolo, artista, etichetta, catalogo…"
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-accent"
          />
        </div>
        <select value={fFormat} onChange={(e) => setFFormat(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg text-xs px-3 py-2 focus:outline-none">
          <option value="">Tutti i formati</option>
          {formats.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select value={fArtist} onChange={(e) => setFArtist(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg text-xs px-3 py-2 focus:outline-none max-w-[180px]">
          <option value="">Tutti gli artisti</option>
          {artists.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select value={fDecade} onChange={(e) => setFDecade(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg text-xs px-3 py-2 focus:outline-none">
          <option value="">Tutti i decenni</option>
          {decades.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        {(q || fFormat || fArtist || fDecade) && (
          <button onClick={() => { setQ(""); setFFormat(""); setFArtist(""); setFDecade(""); }} className="text-xs text-zinc-500 hover:text-zinc-200 px-2">
            Azzera
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-400 mb-4">{error}</p>}
      {dataLoading && <p className="text-sm text-zinc-500">Caricamento della collezione…</p>}

      {!dataLoading && items.length === 0 && (
        <div className="text-center py-16 text-sm text-zinc-500">
          <p className="mb-4">La tua collezione è vuota.</p>
          <button onClick={() => setAdding(true)} className="text-accent underline mr-4">Aggiungi il primo disco</button>
          <button onClick={() => setImporting(true)} className="text-accent underline">Importa da Excel</button>
        </div>
      )}

      {!dataLoading && items.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-zinc-500">Nessun disco corrisponde ai filtri.</p>
      )}

      {filtered.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((i) => (
            <div key={i.id} className="glass rounded-xl p-4 flex gap-3 group">
              <div className="w-16 h-16 rounded-lg bg-white/5 border border-white/10 shrink-0 overflow-hidden flex items-center justify-center">
                {i.cover_url
                  ? <img src={i.cover_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                  : <i className="fa-solid fa-compact-disc text-zinc-600 text-xl"></i>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{i.title}</p>
                <p className="text-sm text-accent truncate">{i.artist}</p>
                <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                  {[i.original_year, i.format, i.media_condition].filter(Boolean).join(" · ")}
                </p>
                {(i.label || i.catalog_number) && (
                  <p className="text-[11px] text-zinc-500 truncate">{[i.label, i.catalog_number].filter(Boolean).join(" — ")}</p>
                )}
              </div>
              <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                <button onClick={() => setEditing(i)} aria-label="Modifica" className="text-zinc-500 hover:text-accent p-1"><i className="fa-solid fa-pen text-xs"></i></button>
                <button onClick={() => handleDelete(i)} aria-label="Elimina" className="text-zinc-500 hover:text-red-400 p-1"><i className="fa-solid fa-trash text-xs"></i></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <CollectionAddFlow onClose={() => setAdding(false)} onSaved={onSaved} />
      )}
      {editing && (
        <CollectionItemForm
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}
      {importing && (
        <CollectionImport
          onClose={() => setImporting(false)}
          onImported={reload}
        />
      )}
      {syncing && discogsUser && (
        <CollectionSync
          username={discogsUser}
          onClose={() => setSyncing(false)}
          onDone={reload}
        />
      )}
    </div>
  );
}
