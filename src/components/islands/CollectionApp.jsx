import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { listItems, deleteItem, decadeOf } from "../../lib/collection";
import { getProfile } from "../../lib/profile";
import CollectionItemForm from "./CollectionItemForm";
import CollectionAddFlow from "./CollectionAddFlow";
import CollectionImport from "./CollectionImport";
import CollectionSync from "./CollectionSync";
import MediaCard from "./MediaCard";

/**
 * Riga di `collection_items` nella forma "album" che l'overlay di dettaglio si
 * aspetta. `coverUrl` fa usare la copertina della stampa posseduta invece di
 * quella generica risolta dalla funzione `cover`.
 */
/**
 * L'anno da mostrare su una card della Collezione.
 *
 * Due colonne, due significati: `original_year` e' l'anno dell'album,
 * `edition_year` quello della stampa posseduta. La card mostrava sempre il
 * primo, ma la sincronizzazione Discogs ci scriveva dentro l'anno della
 * stampa: un disco del 1969 comprato in ristampa usciva "2010".
 *
 * La regola qui vale anche per le righe gia' salvate con quel difetto, e
 * senza doverle riparare: quando i due anni COINCIDONO non si puo' sapere se
 * e' perche' l'album e' della stessa annata della stampa o perche' il valore
 * e' stato copiato, quindi si dice "stampa <anno>" — che nel dubbio e'
 * comunque vero, perche' quella stampa la possiedi davvero. Si mostra
 * `original_year` nudo solo quando aggiunge informazione, cioe' quando e'
 * diverso dall'anno della stampa.
 */
function annoDaMostrare(i) {
  const orig = i.original_year ? String(i.original_year) : "";
  const ed = i.edition_year ? String(i.edition_year) : "";
  if (orig && orig !== ed) return orig;
  if (ed) return `stampa ${ed}`;
  return orig;
}

function toAlbum(i) {
  return {
    id: i.id,
    artist: i.artist,
    title: i.title,
    genre: i.genre || "",
    year: i.original_year ? String(i.original_year) : "",
    coverUrl: i.cover_url || "",
  };
}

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
  const [fGenre, setFGenre] = useState("");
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
  // Il formato non è più un filtro: da Discogs arriva sempre vinile. Il genere sì.
  const genres = useMemo(
    () =>
      [...new Set(items.map((i) => i.genre).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [items]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => {
      if (fGenre && i.genre !== fGenre) return false;
      if (fArtist && i.artist !== fArtist) return false;
      if (fDecade && decadeOf(i.original_year) !== fDecade) return false;
      if (needle) {
        const hay = [i.title, i.artist, i.genre, i.label, i.catalog_number, i.notes, i.edition_desc]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [items, q, fGenre, fArtist, fDecade]);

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
            Aggiorna da Discogs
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
        <select value={fGenre} onChange={(e) => setFGenre(e.target.value)} className={`${chip} max-w-[180px]`}>
          <option value="">Tutti i generi</option>
          {genres.map((x) => (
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
        {(q || fGenre || fArtist || fDecade) && (
          <button
            onClick={() => {
              setQ("");
              setFGenre("");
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
          <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px] font-semibold text-accent-text">
            <button onClick={() => setAdding(true)} className="hover:underline">Aggiungi il primo disco</button>
            <button
              onClick={() =>
                discogsUser ? setSyncing(true) : (window.location.href = "/profilo#discogs")
              }
              className="hover:underline"
            >
              Importa da Discogs
            </button>
            <button onClick={() => setImporting(true)} className="hover:underline">Importa da Excel</button>
          </div>
        </div>
      )}

      {!dataLoading && items.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-ink-muted">Nessun disco corrisponde ai filtri.</p>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {filtered.map((i, n) => (
            <MediaCard
              key={i.id}
              album={toAlbum(i)}
              // lo scaglionamento di AlbumCover riparte ogni 8: una collezione di
              // 200 dischi senza copertina non deve aspettare 70 secondi
              // il tetto allo scaglionamento sta dentro AlbumCover (SCAGLIONI):
              // qui si passa la posizione vera e basta
              coverIndex={n}
              coverUrl={i.cover_url || ""}
              meta={[annoDaMostrare(i), i.genre, i.media_condition].filter(Boolean).join(" · ")}
              onEdit={() => setEditing(i)}
              onRemove={() => handleDelete(i)}
              removeLabel={`Rimuovi ${i.title} dalla collezione`}
            />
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
