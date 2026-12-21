import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useLibrary } from "../../hooks/useLibrary";
import { STATUSES, formatLabel, decadeOf, deleteAlbum } from "../../lib/collection";
import { removeFavorite } from "../../lib/library";
import MediaCard from "./MediaCard";
import FormatChips from "./FormatChips";
import CopyEditor from "./CopyEditor";
import CollectionAddFlow from "./CollectionAddFlow";

// filtro formato: '' = tutto · 'salvati' = senza copie · altrimenti id del formato
const FORMAT_FILTERS = [
  { id: "", label: "Tutto" },
  { id: "salvati", label: "Solo salvati" },
  { id: "vinile", label: "Vinile" },
  { id: "cd", label: "CD" },
  { id: "digitale", label: "MP3" },
];

function Skeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6" aria-live="polite" aria-busy="true" aria-label="Carico il catalogo">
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

/**
 * Catalogo unico: tutto ciò che hai salvato o possiedi, in una sola lista.
 * Un album "salvato" non ha copie; quando lo compri (o lo vuoi in un formato) gli
 * aggiungi una copia con i pulsanti-formato, e da "Dettagli" la catalogi a piacere.
 */
export default function CatalogApp() {
  const { user, loading, configured } = useAuth();
  const { entries, loading: dataLoading, loaded, error } = useLibrary();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [q, setQ] = useState("");
  const [fFormat, setFFormat] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fArtist, setFArtist] = useState("");
  const [fDecade, setFDecade] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // { entry, copy }
  const [actionError, setActionError] = useState("");

  // copie rilevanti per il filtro formato corrente
  const copiesFor = (e) => (fFormat && fFormat !== "salvati" ? e.copies.filter((c) => c.format === fFormat) : e.copies);

  const artists = useMemo(
    () => [...new Set(entries.map((e) => e.artist).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [entries]
  );
  const decades = useMemo(
    () => [...new Set(entries.map((e) => decadeOf(e.year)).filter(Boolean))].sort(),
    [entries]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (fFormat === "salvati") { if (e.copies.length) return false; }
      else if (fFormat && !e.copies.some((c) => c.format === fFormat)) return false;
      if (fStatus && !copiesFor(e).some((c) => c.status === fStatus)) return false;
      if (fArtist && e.artist !== fArtist) return false;
      if (fDecade && decadeOf(e.year) !== fDecade) return false;
      if (needle) {
        const hay = [e.title, e.artist, e.notes, ...e.copies.flatMap((c) => [c.label, c.catalog_number, c.edition_desc, c.notes])]
          .filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, q, fFormat, fStatus, fArtist, fDecade]);

  async function remove(entry) {
    if (!window.confirm(`Togliere “${entry.title}” di ${entry.artist} dal catalogo? Se ha copie, spariscono anche quelle.`)) return;
    setActionError("");
    try {
      await deleteAlbum(entry.id);
      removeFavorite(entry.artist, entry.title).catch(() => {}); // pulisce anche il cuore in Scopri, se c'è
    } catch (err) {
      setActionError(err?.message || "Eliminazione non riuscita.");
    }
  }

  function openAdd() {
    window.dispatchEvent(new CustomEvent("ft:library-add"));
  }
  useEffect(() => {
    const h = () => setAdding(true);
    window.addEventListener("ft:library-add", h);
    return () => window.removeEventListener("ft:library-add", h);
  }, []);

  if (!mounted || loading || (user && !loaded)) return <Skeleton />;

  if (!configured || !user) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
        <p className="text-ink font-semibold">Catalogo protetto</p>
        <p className="text-sm text-ink-muted mt-1.5">Accedi per consultare i tuoi dischi.</p>
        <button onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
          className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2">
          Accedi
        </button>
      </div>
    );
  }

  const chip = "rounded-pill bg-paper-sunk text-base px-3.5 py-1 focus:outline-none";
  const seg = (on) =>
    `tap rounded-pill px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? "bg-accent text-accent-ink" : "bg-paper-sunk text-ink-muted hover:text-ink"
    }`;

  return (
    <div className="flex flex-col gap-5">
      {adding && <CollectionAddFlow defaultFormat={null} onClose={() => setAdding(false)} />}
      {editing && <CopyEditor album={editing.entry} copy={editing.copy} onClose={() => setEditing(null)} />}

      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Catalogo</h1>
          <p className="text-xs text-ink-muted mt-1">
            {entries.length} {entries.length === 1 ? "album" : "album"} · salvati, posseduti e desiderati in un unico posto
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a href="/esplora" className="tap text-[13px] font-semibold rounded-pill bg-paper-sunk text-ink px-4 py-2 hover:bg-paper-card transition">
            Esplora
          </a>
          <button onClick={openAdd} className="tap text-[13px] font-semibold rounded-pill bg-accent text-accent-ink px-4 py-2 transition hover:bg-accent-hover">
            + Aggiungi
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Formato">
        {FORMAT_FILTERS.map((f) => (
          <button key={f.id} type="button" className={seg(fFormat === f.id)} onClick={() => setFFormat(f.id)}>{f.label}</button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per titolo, artista, etichetta…"
          className="flex-1 min-w-[200px] rounded-pill bg-paper-sunk px-4 py-2 focus:outline-none" />
        {fFormat !== "salvati" && (
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={`${chip} font-medium`} aria-label="Stato">
            <option value="">Tutti gli stati</option>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        )}
        <select value={fArtist} onChange={(e) => setFArtist(e.target.value)} className={chip} aria-label="Artista">
          <option value="">Tutti gli artisti</option>
          {artists.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select value={fDecade} onChange={(e) => setFDecade(e.target.value)} className={chip} aria-label="Decennio">
          <option value="">Tutti i decenni</option>
          {decades.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {(error || actionError) && <p className="text-sm text-accent-text">{error || actionError}</p>}
      {dataLoading && entries.length === 0 && <Skeleton />}

      {!dataLoading && entries.length === 0 && (
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
          <p className="text-ink font-semibold">Il tuo catalogo è ancora vuoto</p>
          <p className="text-sm text-ink-muted mt-1.5">Scopri dischi per atmosfera, oppure aggiungine uno a mano.</p>
          <div className="flex justify-center gap-2 mt-4">
            <a href="/esplora" className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2">Esplora per mood</a>
            <button onClick={openAdd} className="tap rounded-pill bg-paper-sunk text-ink text-[13px] font-semibold px-4 py-2">+ Aggiungi</button>
          </div>
        </div>
      )}

      {entries.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-ink-muted">Nessun album con questi filtri.</p>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {filtered.map((e, n) => {
            const copies = copiesFor(e);
            const copy = copies[0];
            const album = { artist: e.artist, title: e.title, year: e.year, coverUrl: e.coverUrl };
            return (
              <div key={e.id} className="relative group">
                <MediaCard
                  album={{ id: e.id, ...album, genre: "" }}
                  coverIndex={n}
                  coverUrl={e.coverUrl}
                  meta={[e.year, e.copies.length === 0 ? "Salvato" : null, copy?.edition_desc].filter(Boolean).join(" · ")}
                  onRemove={() => remove(e)}
                  removeLabel={`Togli ${e.title} dal catalogo`}
                />
                <div className="mt-2"><FormatChips album={album} /></div>
                {copy && (
                  <div className="mt-1.5 flex justify-end text-[12px]">
                    <button onClick={() => setEditing({ entry: e, copy })} className="tap text-ink-muted hover:text-accent-text font-semibold underline">
                      Dettagli{copies.length > 1 ? ` (${copies.length} copie)` : ""}{fFormat && fFormat !== "salvati" ? ` · ${formatLabel(fFormat)}` : ""}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
