import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { listItems, deleteItem, addItem, updateItem, decadeOf } from "../../lib/collection";
import MediaCard from "./MediaCard";
import LibrarySearchAdd from "./LibrarySearchAdd";
import LibraryApp from "./LibraryApp";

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
        </div>
      ))}
    </div>
  );
}

export default function CollectionApp({ currentTab = "vinile" }) {
  const { user, loading, configured } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [items, setItems] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState("");

  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fGenre, setFGenre] = useState("");
  const [fArtist, setFArtist] = useState("");
  const [fDecade, setFDecade] = useState("");

  const [adding, setAdding] = useState(false);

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
    } else {
      setItems([]);
    }
  }, [user?.id]);

  // SPOSTATI QUI: Tutti gli hook useMemo prima dell'early return
  const tabFormatMap = {
    vinile: "vinile",
    cd: "cd",
    mp3: "mp3",
  };
  const activeFormat = tabFormatMap[currentTab] || "vinile";

  const formatItems = useMemo(() => {
    return items.filter((i) => (i.format || "vinile").toLowerCase() === activeFormat);
  }, [items, activeFormat]);

  const artists = useMemo(
    () => [...new Set(formatItems.map((i) => i.artist).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [formatItems]
  );
  
  const genres = useMemo(
    () => [...new Set(formatItems.map((i) => i.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [formatItems]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return formatItems.filter((i) => {
      if (fStatus && (i.status || "In Collezione") !== fStatus) return false;
      if (fGenre && i.genre !== fGenre) return false;
      if (fArtist && i.artist !== fArtist) return false;
      if (fDecade && decadeOf(i.original_year) !== fDecade) return false;
      if (needle) {
        const hay = [i.title, i.artist, i.genre, i.label, i.catalog_number, i.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [formatItems, q, fStatus, fGenre, fArtist, fDecade]);

  // SOLO ORA facciamo l'early return se il tab è "salvati"
  if (currentTab === "salvati") {
    return <LibraryApp />;
  }

  async function handleDelete(item) {
    if (!window.confirm(`Rimuovere "${item.title}" di ${item.artist} dal formato ${activeFormat.toUpperCase()}?`)) return;
    try {
      await deleteItem(item.id);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (err) {
      alert(err.message || "Eliminazione non riuscita.");
    }
  }

  async function toggleDownloaded(item) {
    const newStatus = !item.downloaded;
    try {
      await updateItem(item.id, { downloaded: newStatus });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, downloaded: newStatus } : x)));
    } catch {
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, downloaded: newStatus } : x))
      );
    }
  }

  async function promoteToFormat(item, targetFormat) {
    try {
      const newItem = {
        artist: item.artist,
        title: item.title,
        genre: item.genre,
        original_year: item.original_year,
        cover_url: item.cover_url,
        format: targetFormat,
        status: "Wishlist",
        notes: `Aggiunto da collezione ${item.format || 'MP3'}`,
      };
      const saved = await addItem(newItem);
      onSaved(saved, false);
      alert(`"${item.title}" è stato aggiunto anche alla tua Wishlist in ${targetFormat.toUpperCase()}!`);
    } catch (err) {
      alert(err.message || "Impossibile aggiungere il disco nel nuovo formato.");
    }
  }

  function onSaved(saved, wasEditing) {
    setItems((prev) =>
      wasEditing ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]
    );
  }

  if (!mounted || loading) {
    return <CollectionSkeleton />;
  }

  if (!configured || !user) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
        <p className="text-ink font-semibold">Collezione protetta</p>
        <p className="text-sm text-ink-muted mt-1.5">Accedi per consultare i tuoi dischi.</p>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
          className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
        >
          Accedi
        </button>
      </div>
    );
  }

  const chip = "rounded-pill bg-paper-sunk text-base px-3.5 py-1 focus:outline-none";

  return (
    <div>
      <div className="mb-6">
        <LibrarySearchAdd defaultFormat={activeFormat} onSaved={(newItem) => onSaved(newItem, false)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <p className="text-[13px] font-mono uppercase tracking-meta text-ink-muted">
          {filtered.length} {filtered.length === 1 ? "disco" : "dischi"} in {activeFormat.toUpperCase()}
        </p>
        <button
          onClick={() => setAdding(true)}
          className="tap text-[13px] font-semibold rounded-pill bg-accent text-accent-ink px-4 py-2 transition hover:bg-accent-hover"
        >
          + Aggiungi {activeFormat.toUpperCase()}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca per titolo, artista…"
          className="flex-1 min-w-[200px] rounded-pill bg-paper-sunk px-4 py-2 focus:outline-none"
        />
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={`${chip} font-medium`}>
          <option value="">Tutti gli stati</option>
          <option value="In Collezione">In Collezione</option>
          <option value="Wishlist">Wishlist (Da Avere/Scaricare)</option>
          {activeFormat !== "mp3" && <option value="Da Vendere">Da Vendere</option>}
        </select>
        <select value={fGenre} onChange={(e) => setFGenre(e.target.value)} className={chip}>
          <option value="">Tutti i generi</option>
          {genres.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <select value={fArtist} onChange={(e) => setFArtist(e.target.value)} className={chip}>
          <option value="">Tutti gli artisti</option>
          {artists.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
      </div>

      {error && <p className="text-sm text-accent-text mb-4">{error}</p>}
      {dataLoading && <CollectionSkeleton />}

      {!dataLoading && formatItems.length === 0 && (
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
          <p className="text-ink font-semibold">Nessun elemento in {activeFormat.toUpperCase()}</p>
          <button onClick={() => setAdding(true)} className="tap mt-3 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2">
            Aggiungi il primo
          </button>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {filtered.map((i, n) => {
            const isMp3 = activeFormat === "mp3";
            const isDownloaded = Boolean(i.downloaded);
            const statusLabel = i.status || "In Collezione";

            return (
              <div key={i.id} className="relative group">
                <MediaCard
                  album={toAlbum(i)}
                  coverIndex={n}
                  coverUrl={i.cover_url || ""}
                  meta={[
                    annoDaMostrare(i),
                    i.genre,
                    statusLabel !== "In Collezione" ? statusLabel : null
                  ].filter(Boolean).join(" · ")}
                  onRemove={() => handleDelete(i)}
                  removeLabel={`Rimuovi ${i.title}`}
                />

                {isMp3 && (
                  <div className="mt-2 flex items-center justify-between bg-paper-sunk/60 rounded-pill px-3 py-1 text-xs">
                    <span className="text-ink-muted font-medium">Scaricato DAP:</span>
                    <button
                      onClick={() => toggleDownloaded(i)}
                      className={`tap font-bold px-2.5 py-0.5 rounded-pill transition ${
                        isDownloaded
                          ? "bg-emerald-600 text-white"
                          : "bg-amber-600/20 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {isDownloaded ? "✓ SÌ" : "✕ NO"}
                    </button>
                  </div>
                )}

                <div className="mt-1.5 flex gap-1 justify-end text-[11px] text-ink-muted">
                  <span className="opacity-70">Aggiungi a:</span>
                  {activeFormat !== "vinile" && (
                    <button onClick={() => promoteToFormat(i, "vinile")} className="hover:text-accent-text font-semibold underline">
                      + Vinile
                    </button>
                  )}
                  {activeFormat !== "cd" && (
                    <button onClick={() => promoteToFormat(i, "cd")} className="hover:text-accent-text font-semibold underline">
                      + CD
                    </button>
                  )}
                  {activeFormat !== "mp3" && (
                    <button onClick={() => promoteToFormat(i, "mp3")} className="hover:text-accent-text font-semibold underline">
                      + MP3
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
