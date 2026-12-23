import { useEffect, useRef, useState } from "react";
import ModalShell from "./ModalShell";
import { searchCatalogText } from "../../lib/catalog";
import { addToLibrary, findEntry, formatState, FORMATS, CHIP_FORMATS } from "../../lib/collection";
import { useLibrary } from "../../hooks/useLibrary";

// "Artista - Titolo" scritto in un campo solo → due campi (per l'inserimento a mano).
function splitArtistTitle(q) {
  const parts = String(q || "").split(/\s[-–—]\s/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
  return { artist: "", title: String(q || "").trim() };
}

/**
 * Aggiungi un album alla libreria: cerca, scegli formato e stato, tocca "Aggiungi".
 * La finestra resta aperta così puoi aggiungerne altri di seguito.
 * Se non lo trovi puoi inserirlo a mano.
 */
export default function CollectionAddFlow({ defaultFormat = null, onClose }) {
  useLibrary(); // aggiorna "già in libreria" dopo ogni aggiunta
  const [format, setFormat] = useState(defaultFormat); // null = "Solo salvato", senza copia
  const [status, setStatus] = useState("posseduto");
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [manual, setManual] = useState(null); // null = chiuso, altrimenti { title, artist, year }
  const reqRef = useRef(0);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) {
      setResults(null);
      setError("");
      return;
    }
    const timer = setTimeout(async () => {
      const id = ++reqRef.current;
      setSearching(true);
      setError("");
      try {
        const r = await searchCatalogText(t);
        if (id === reqRef.current) setResults(r);
      } catch (e) {
        if (id === reqRef.current) {
          setResults([]);
          setError(e?.message || "Ricerca non riuscita. Riprova tra poco.");
        }
      } finally {
        if (id === reqRef.current) setSearching(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [q]);

  async function add(album, key) {
    setError("");
    setPending(key);
    try {
      const entry = findEntry(album.artist, album.title);
      if (entry && (format === null || formatState(entry, format).status !== "none")) return;
      await addToLibrary({
        title: album.title,
        artist: album.artist,
        year: album.year,
        coverUrl: album.thumb || "",
        format,
        status: format === null ? "desiderato" : status,
      });
    } catch (err) {
      setError(err?.message || "Non sono riuscito ad aggiungere l'album.");
    } finally {
      setPending("");
    }
  }

  const seg = (on) =>
    `tap rounded-pill px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? "bg-accent text-accent-ink" : "bg-paper-sunk text-ink-muted hover:text-ink"
    }`;
  const inputCls = "w-full rounded bg-paper-sunk px-3 py-2 text-base focus:outline-none";

  return (
    <ModalShell title="Aggiungi alla libreria" onClose={onClose}>
      <div className="flex flex-wrap gap-2 mb-2" role="group" aria-label="Formato">
        <button type="button" onClick={() => setFormat(null)} className={seg(format === null)}>Solo salvato</button>
        {FORMATS.map((f) => (
          <button key={f.id} type="button" onClick={() => setFormat(f.id)} className={seg(format === f.id)}>
            {f.short}
          </button>
        ))}
      </div>
      {format !== null && (
        <div className="flex gap-2 mb-4" role="group" aria-label="Stato">
          <button type="button" onClick={() => setStatus("posseduto")} className={seg(status === "posseduto")}>Ce l'ho</button>
          <button type="button" onClick={() => setStatus("desiderato")} className={seg(status === "desiderato")}>Lo voglio</button>
        </div>
      )}
      {format === null && <div className="mb-4" />}

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cerca nel catalogo per titolo o artista…"
        aria-label="Cerca un album"
        autoFocus
        className={inputCls}
      />

      {searching && <p className="text-sm text-ink-muted mt-3">Cerco…</p>}
      {error && <p className="text-sm text-accent-text mt-3">{error}</p>}

      {!searching && results && results.length === 0 && !error && (
        <p className="text-sm text-ink-muted mt-3">Nessun risultato per “{q.trim()}”.</p>
      )}

      {results && results.length > 0 && (
        <ul className="flex flex-col gap-2 mt-3">
          {results.map((a) => {
            const key = `${a.id}`;
            const entry = findEntry(a.artist, a.title);
            const done = format === null ? Boolean(entry) : formatState(entry, format).status !== "none";
            return (
              <li key={key} className="flex items-center gap-3 rounded bg-paper-card p-2.5">
                <div className="w-12 h-12 rounded bg-paper-deep shrink-0 overflow-hidden">
                  {a.thumb && <img src={a.thumb} alt="" loading="lazy" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-card-title text-ink truncate">{a.title}</p>
                  <p className="text-[13px] text-ink-muted truncate">
                    {a.artist}
                    {a.year ? <span className="font-mono"> · {a.year}</span> : null}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => add(a, key)}
                  disabled={done || pending === key}
                  className={`tap shrink-0 rounded-pill text-[13px] font-semibold px-4 py-2 transition ${
                    done || pending === key ? "bg-paper-sunk text-ink-muted" : "bg-accent text-accent-ink hover:bg-accent-hover"
                  }`}
                >
                  {done ? "Già qui" : pending === key ? "Aggiungo…" : "Aggiungi"}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-5 pt-4 border-t border-paper-sunk">
        {!manual ? (
          <button
            type="button"
            className="tap text-[13px] text-ink-muted hover:text-ink underline"
            onClick={() => {
              const g = splitArtistTitle(q);
              setManual({ title: g.title || q.trim(), artist: g.artist || "", year: "" });
            }}
          >
            Non lo trovi? Inseriscilo a mano
          </button>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!manual.title.trim() || !manual.artist.trim()) return setError("Titolo e artista sono obbligatori.");
              add({ ...manual, thumb: "" }, "manual").then(() => setManual(null));
            }}
          >
            <input className={inputCls} placeholder="Titolo" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
            <input className={inputCls} placeholder="Artista" value={manual.artist} onChange={(e) => setManual({ ...manual, artist: e.target.value })} />
            <input className={inputCls} placeholder="Anno (facoltativo)" inputMode="numeric" value={manual.year} onChange={(e) => setManual({ ...manual, year: e.target.value })} />
            <button type="submit" disabled={pending === "manual"} className="tap self-start rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2">
              {pending === "manual" ? "Aggiungo…" : "Aggiungi a mano"}
            </button>
          </form>
        )}
      </div>
    </ModalShell>
  );
}
