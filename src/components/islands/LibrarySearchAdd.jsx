import { useEffect, useMemo, useRef, useState } from "react";
import { searchAlbums } from "../../lib/discogs";
import { addFavorite, albumId } from "../../lib/library";
import { requireAuth } from "../../lib/auth";
import { useFavorites } from "../../hooks/useFavorites";

/**
 * Ricerca diretta di album (livello "master" Discogs) da aggiungere ai Preferiti
 * senza passare da /scopri. Stesso standard di verifica del resto del sito
 * (Discogs) e stesso flusso di salvataggio dell'overlay (`requireAuth`).
 */
export default function LibrarySearchAdd() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null); // null = nessuna ricerca ancora
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [addError, setAddError] = useState("");
  const [pendingId, setPendingId] = useState(""); // album in corso di salvataggio
  const reqRef = useRef(0);

  // "Salvato" viene dallo store dei preferiti: si aggiorna da solo dopo un
  // salvataggio fatto qui, dall'overlay, o dopo un logout.
  const { items: favorites } = useFavorites();
  const savedIds = useMemo(() => new Set(favorites.map((a) => a.id)), [favorites]);

  async function run(term) {
    const t = term.trim();
    if (t.length < 2) return;
    const id = ++reqRef.current;
    setSearching(true);
    setError("");
    try {
      const r = await searchAlbums(t);
      if (id !== reqRef.current) return;
      setResults(r);
    } catch (e) {
      if (id !== reqRef.current) return;
      setResults([]);
      setError(e?.message || "Ricerca non riuscita. Riprova tra poco.");
    } finally {
      if (id === reqRef.current) setSearching(false);
    }
  }

  // Ricerca con debounce
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) {
      setResults(null);
      setError("");
      return;
    }
    const timer = setTimeout(() => run(t), 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function add(album) {
    const payload = {
      artist: album.artist,
      title: album.title,
      genre: album.genre || "",
      year: album.year || "",
      description: "",
      coverUrl: album.thumb || "",
    };
    const id = albumId(payload.artist, payload.title);
    // Sloggato: requireAuth apre il login e ricorda l'intento, che AuthBridge
    // riesegue al ritorno. Nessun salvataggio locale di riserva.
    requireAuth({
      type: "save-favorite",
      payload,
      run: async () => {
        setPendingId(id);
        setAddError("");
        try {
          await addFavorite(payload);
        } catch (err) {
          setAddError(err?.message || "Non sono riuscito a salvare l'album.");
        } finally {
          setPendingId("");
        }
      },
    });
  }

  return (
    <div className="mb-6">
      <div className="flex items-center gap-2 rounded-pill bg-paper-sunk px-4 h-12 max-w-xl transition-shadow focus-within:shadow-[0_0_0_2px_rgb(var(--ft-ink)/0.22)]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px] text-ink-muted shrink-0" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run(q)}
          placeholder="Cerca un album da aggiungere…"
          aria-label="Cerca un album da aggiungere ai preferiti"
          className="ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-ink placeholder:text-ink-muted"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label="Pulisci"
            className="tap shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-ink-muted hover:text-ink"
          >
            <span aria-hidden="true" className="text-lg leading-none">×</span>
          </button>
        )}
      </div>

      {q.trim().length >= 2 && (
        <div className="mt-3 max-w-xl">
          {searching && (
            <ul
              className="flex flex-col gap-2"
              aria-live="polite"
              aria-busy="true"
              aria-label="Cerco su Discogs"
            >
              {[0, 1, 2].map((i) => (
                <li
                  key={i}
                  className="flex items-center gap-3 rounded bg-paper-card p-2.5"
                  style={{ "--sk-delay": `${i * 0.14}s` }}
                >
                  <div className="skeleton w-12 h-12 rounded shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="skeleton h-3.5 w-2/3 rounded-pill" />
                    <div className="skeleton h-3 w-2/5 rounded-pill mt-2" />
                  </div>
                  <div className="skeleton h-9 w-24 rounded-pill shrink-0" />
                </li>
              ))}
            </ul>
          )}

          {!searching && error && <p className="text-sm text-accent-text px-1">{error}</p>}

          {addError && <p className="text-sm text-accent-text px-1 mb-2">{addError}</p>}

          {!searching && !error && results && results.length === 0 && (
            <p className="text-sm text-ink-muted px-1">
              Nessun album trovato per “{q.trim()}”. Prova con titolo e artista.
            </p>
          )}

          {!searching && results && results.length > 0 && (
            <ul className="flex flex-col gap-2">
              {results.map((a) => {
                const key = albumId(a.artist, a.title);
                const already = savedIds.has(key);
                const saving = pendingId === key;
                const meta = [a.year, a.genre].filter(Boolean).join(" · ");
                return (
                  <li
                    key={a.id}
                    className="flex items-center gap-3 rounded bg-paper-card p-2.5"
                  >
                    <div className="w-12 h-12 rounded bg-paper-deep shrink-0 overflow-hidden">
                      {a.thumb && (
                        <img src={a.thumb} alt="" loading="lazy" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-card-title text-ink truncate">{a.title}</p>
                      <p className="text-[13px] text-ink-muted truncate">
                        {a.artist}
                        {meta && <span className="font-mono"> · {meta}</span>}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => add(a)}
                      disabled={already || saving}
                      aria-busy={saving}
                      className={`tap shrink-0 rounded-pill text-[13px] font-semibold px-4 py-2 transition ${
                        already || saving
                          ? "bg-paper-sunk text-ink-muted"
                          : "bg-accent text-accent-ink hover:bg-accent-hover"
                      }`}
                    >
                      {already ? "Salvato" : saving ? "Salvo…" : "Aggiungi"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
