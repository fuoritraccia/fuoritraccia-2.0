import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useLibrary } from "../../hooks/useLibrary";
import {
  formatState, formatLabel, statusLabel, STATUSES, decadeOf,
  updateCopy, deleteCopy, reloadLibrary,
} from "../../lib/collection";
import MediaCard from "./MediaCard";
import FormatChips from "./FormatChips";
import CopyEditor from "./CopyEditor";
import CollectionAddFlow from "./CollectionAddFlow";
import LibraryApp from "./LibraryApp";

// id dei tab nella pagina → formato nel database
const TAB_TO_FORMAT = { vinile: "vinile", cd: "cd", mp3: "digitale" };

function Skeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6" aria-live="polite" aria-busy="true" aria-label="Carico la collezione">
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
  const { entries, loading: dataLoading, loaded, error } = useLibrary();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fArtist, setFArtist] = useState("");
  const [fDecade, setFDecade] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // { entry, copy }
  const [actionError, setActionError] = useState("");

  const activeFormat = TAB_TO_FORMAT[currentTab] || "vinile";

  // Album che hanno almeno una copia nel formato del tab
  const inFormat = useMemo(
    () => entries.filter((e) => e.copies.some((c) => c.format === activeFormat)),
    [entries, activeFormat]
  );
  const artists = useMemo(
    () => [...new Set(inFormat.map((e) => e.artist).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [inFormat]
  );
  const decades = useMemo(
    () => [...new Set(inFormat.map((e) => decadeOf(e.year)).filter(Boolean))].sort(),
    [inFormat]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inFormat.filter((e) => {
      const mine = e.copies.filter((c) => c.format === activeFormat);
      if (fStatus && !mine.some((c) => c.status === fStatus)) return false;
      if (fArtist && e.artist !== fArtist) return false;
      if (fDecade && decadeOf(e.year) !== fDecade) return false;
      if (needle) {
        const hay = [e.title, e.artist, e.notes, ...mine.flatMap((c) => [c.label, c.catalog_number, c.edition_desc, c.notes])]
          .filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [inFormat, q, fStatus, fArtist, fDecade, activeFormat]);

  if (currentTab === "salvati") return <LibraryApp />;

  async function toggleDownloaded(copy) {
    setActionError("");
    try {
      await updateCopy(copy.id, { downloaded: !copy.downloaded });
    } catch (err) {
      setActionError(err?.message || "Non sono riuscito ad aggiornare.");
    }
  }

  async function removeFromFormat(entry) {
    const mine = entry.copies.filter((c) => c.format === activeFormat);
    if (!window.confirm(`Togliere “${entry.title}” di ${entry.artist} dal formato ${formatLabel(activeFormat)}?`)) return;
    setActionError("");
    try {
      for (const c of mine) await deleteCopy(c.id);
    } catch (err) {
      setActionError(err?.message || "Eliminazione non riuscita.");
      reloadLibrary();
    }
  }

  if (!mounted || loading || (user && !loaded)) return <Skeleton />;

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
  const label = formatLabel(activeFormat);

  return (
    <div>
      {adding && <CollectionAddFlow defaultFormat={activeFormat} onClose={() => setAdding(false)} />}
      {editing && (
        <CopyEditor
          album={editing.entry}
          copy={editing.copy}
          onClose={() => setEditing(null)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <p className="text-[13px] font-mono uppercase tracking-meta text-ink-muted">
          {filtered.length} {filtered.length === 1 ? "disco" : "dischi"} · {label}
        </p>
        <button
          onClick={() => setAdding(true)}
          className="tap text-[13px] font-semibold rounded-pill bg-accent text-accent-ink px-4 py-2 transition hover:bg-accent-hover"
        >
          + Aggiungi
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca per titolo, artista, etichetta…"
          className="flex-1 min-w-[200px] rounded-pill bg-paper-sunk px-4 py-2 focus:outline-none"
        />
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={`${chip} font-medium`}>
          <option value="">Tutti gli stati</option>
          {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select value={fArtist} onChange={(e) => setFArtist(e.target.value)} className={chip}>
          <option value="">Tutti gli artisti</option>
          {artists.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select value={fDecade} onChange={(e) => setFDecade(e.target.value)} className={chip}>
          <option value="">Tutti i decenni</option>
          {decades.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {(error || actionError) && <p className="text-sm text-accent-text mb-4">{error || actionError}</p>}
      {dataLoading && inFormat.length === 0 && <Skeleton />}

      {!dataLoading && inFormat.length === 0 && (
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
          <p className="text-ink font-semibold">Nessun disco in formato {label}</p>
          <button onClick={() => setAdding(true)} className="tap mt-3 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2">
            Aggiungi il primo
          </button>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {filtered.map((e, n) => {
            const st = formatState(e, activeFormat);
            const copy = st.copies[0];
            const album = { artist: e.artist, title: e.title, year: e.year, coverUrl: e.coverUrl };
            return (
              <div key={e.id} className="relative group">
                <MediaCard
                  album={{ id: e.id, ...album, genre: "" }}
                  coverIndex={n}
                  coverUrl={e.coverUrl}
                  meta={[e.year, st.status !== "posseduto" ? statusLabel(st.status) : null,
                         copy?.edition_desc].filter(Boolean).join(" · ")}
                  onRemove={() => removeFromFormat(e)}
                  removeLabel={`Togli ${e.title} da ${label}`}
                />

                <div className="mt-2">
                  <FormatChips album={album} />
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
                  {activeFormat === "digitale" && copy ? (
                    <button
                      onClick={() => toggleDownloaded(copy)}
                      className={`tap rounded-pill px-2.5 py-0.5 font-bold transition ${
                        copy.downloaded ? "bg-accent text-accent-ink" : "bg-paper-sunk text-ink-muted"
                      }`}
                    >
                      {copy.downloaded ? "✓ Scaricato" : "Da scaricare"}
                    </button>
                  ) : <span />}
                  {copy && (
                    <button
                      onClick={() => setEditing({ entry: e, copy })}
                      className="tap text-ink-muted hover:text-accent-text font-semibold underline"
                    >
                      Dettagli{st.count > 1 ? ` (${st.count} copie)` : ""}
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
