import { useEffect, useRef, useState } from "react";
import { addFavorite, removeFavorite, isSavedIn } from "../../lib/library";
import { requireAuth, canSave } from "../../lib/auth";
import { useAuth } from "../../hooks/useAuth";
import { useFavorites } from "../../hooks/useFavorites";
import AlbumCover from "./AlbumCover";
import AlbumInfoPanel from "./AlbumInfoPanel";

function platformsFor(album) {
  const q = encodeURIComponent(`${album.artist} ${album.title}`);
  return [
    { label: "Spotify", url: `https://open.spotify.com/search/${q}` },
    { label: "Apple Music", url: `https://music.apple.com/search?term=${q}` },
    { label: "Amazon Music", url: `https://music.amazon.com/search/${q}` },
    { label: "YouTube", url: `https://www.youtube.com/results?search_query=${q}` },
  ];
}

/**
 * Schermata di dettaglio di un album, condivisa da tutta l'app. Qualsiasi card
 * la apre con `window.dispatchEvent(new CustomEvent("ft:open-album", { detail:{ album } }))`.
 * Full-screen su mobile, pannello centrato su desktop.
 *
 * Apertura: pushState di una voce sentinella così il tasto indietro la chiude
 * senza toccare la cronologia di ricerca di ScopriApp (quando montato su /scopri).
 */
export default function AlbumDetailOverlay() {
  const [album, setAlbum] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const pushedRef = useRef(false);
  const albumRef = useRef(null);

  // "Salvato?" non è più uno stato locale: è una lettura dello store dei
  // preferiti, che è agganciato all'auth. Così al logout il cuore si svuota
  // insieme alla Libreria, senza doverlo sincronizzare a mano.
  const { user, loading: authLoading } = useAuth();
  const { items: favorites } = useFavorites();
  const saved = album ? isSavedIn(favorites, album.artist, album.title) : false;

  // Smonta l'overlay e ripulisce lo stato. `window.__ftAlbumOpen` resta true
  // finché non arriviamo qui: così ScopriApp (che ascolta lo stesso popstate,
  // quando montato su /scopri) sa di dover ignorare il pop e NON rifà il
  // rendering dei risultati.
  function teardown() {
    pushedRef.current = false;
    albumRef.current = null;
    setAlbum(null);
    // Libera il flag solo dopo che tutti i listener di questo popstate hanno
    // girato (l'ordine tra isole non è garantito): così ScopriApp lo vede
    // sempre ancora true e salta il re-render dei risultati.
    setTimeout(() => {
      window.__ftAlbumOpen = false;
    }, 0);
  }

  function open(next) {
    if (!next || !next.title) return;
    albumRef.current = next;
    window.__ftAlbumOpen = true;
    setAlbum(next);
    setSaveError("");
    try {
      window.history.pushState({ ftOverlay: true }, "");
      pushedRef.current = true;
    } catch {
      pushedRef.current = false;
    }
  }

  // Chiusura da Esc / backdrop / freccia: consuma la voce di history spinta
  // all'apertura (→ popstate → teardown). Se non c'era, smonta e basta.
  function requestClose() {
    if (!albumRef.current) return;
    if (pushedRef.current) {
      try {
        window.history.back();
        return;
      } catch {
        /* noop */
      }
    }
    teardown();
  }

  useEffect(() => {
    function onOpen(e) {
      open(e.detail?.album);
    }
    function onClose() {
      // cambio pagina in corso: smonta senza toccare la history
      teardown();
    }
    function onPop() {
      if (albumRef.current) teardown();
    }
    function onKey(e) {
      if (e.key === "Escape") requestClose();
    }
    window.addEventListener("ft:open-album", onOpen);
    window.addEventListener("ft:close-album", onClose);
    // `ft:popstate` = popstate della stessa pagina, rilanciato dallo script di
    // shell in BaseLayout dopo averlo tolto di mano al router di Astro (che
    // altrimenti rifarebbe fetch + swap del documento). È questo il canale su
    // cui arriva la chiusura da tasto indietro; `popstate` resta agganciato per
    // i casi in cui l'evento non passa dallo shim.
    window.addEventListener("ft:popstate", onPop);
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("ft:open-album", onOpen);
      window.removeEventListener("ft:close-album", onClose);
      window.removeEventListener("ft:popstate", onPop);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Blocco dello scroll di fondo
  useEffect(() => {
    if (!album) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [album]);

  if (!album) return null;

  const meta = [album.genre, album.year].filter(Boolean).join(" · ");
  const platforms = platformsFor(album);

  function payloadOf(a) {
    return {
      artist: a.artist,
      title: a.title,
      genre: a.genre || "",
      year: a.year || "",
      description: a.description || "",
      coverUrl: a.coverUrl || "",
    };
  }

  async function write(fn) {
    setBusy(true);
    setSaveError("");
    try {
      await fn();
    } catch (err) {
      setSaveError(err?.message || "Non è riuscito. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  // Senza login non si salva più niente: `requireAuth` apre il modale e
  // ricorda l'intento, che AuthBridge riesegue al ritorno dall'OAuth.
  function toggleSave() {
    if (busy || !album) return;
    if (saved) {
      write(() => removeFavorite(album.artist, album.title));
      return;
    }
    requireAuth({
      type: "save-favorite",
      payload: payloadOf(album),
      run: () => write(() => addFavorite(album)),
    });
  }

  const saveDisabled = busy || !canSave() || authLoading;
  const saveLabel = busy
    ? saved
      ? "Tolgo…"
      : "Salvo…"
    : !canSave()
    ? "Salvataggio non disponibile"
    : !user
    ? "Accedi per salvare"
    : saved
    ? "Salvato nei preferiti"
    : "Salva nei preferiti";

  return (
    <div className="fixed inset-0 z-[60] flex sm:items-center sm:justify-center">
      <div
        className="detail-backdrop absolute inset-0 bg-ink/45"
        onClick={() => requestClose()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${album.title} di ${album.artist}`}
        className="detail-panel relative w-full sm:max-w-2xl bg-paper sm:rounded max-h-[100dvh] sm:max-h-[88vh] overflow-y-auto no-scrollbar"
      >
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-paper/95 backdrop-blur-sm px-4 py-3">
          <button
            onClick={() => requestClose()}
            aria-label="Chiudi"
            className="tap w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-ink-muted hover:text-ink"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-5 h-5">
              <path d="m15 5-7 7 7 7" />
            </svg>
          </button>
          <span className="font-mono text-[11px] uppercase tracking-meta text-ink-muted truncate">
            Dettaglio disco
          </span>
        </div>

        <div className="px-5 sm:px-8 pb-10">
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-7">
            <div className="w-full sm:w-56 shrink-0">
              <AlbumCover artist={album.artist} title={album.title} index={0} coverUrl={album.coverUrl || ""} />
            </div>
            <div className="min-w-0 flex-1">
              {meta && (
                <p className="font-mono text-[12px] uppercase tracking-meta text-accent-text">{meta}</p>
              )}
              <h1 className="text-screen-title sm:text-screen-title-lg text-ink mt-1.5 [text-wrap:balance]">
                {album.title}
              </h1>
              <p className="text-[17px] text-ink-secondary mt-1.5">{album.artist}</p>
              {album.description && (
                <p className="text-[15px] leading-relaxed text-ink-body mt-4 max-w-prose">
                  {album.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 mt-5">
                <button
                  onClick={toggleSave}
                  disabled={saveDisabled}
                  aria-busy={busy}
                  className={`tap rounded-pill px-5 py-2.5 text-sm font-semibold transition ${
                    saveDisabled
                      ? "bg-paper-sunk text-ink-muted cursor-not-allowed"
                      : saved
                      ? "bg-paper-sunk text-ink hover:bg-paper-deep"
                      : "bg-accent text-accent-ink hover:bg-accent-hover"
                  }`}
                >
                  {saveLabel}
                </button>
                <button
                  onClick={() => {
                    const q = `Album simili a "${album.title}" di ${album.artist}, stesso genere e atmosfera ma dischi diversi. Non riproporre "${album.title}".`;
                    window.location.href = `/scopri?mood=${encodeURIComponent(q)}`;
                  }}
                  className="tap rounded-pill px-5 py-2.5 text-sm font-semibold bg-paper-sunk text-ink transition hover:bg-paper-deep"
                >
                  Album simili
                </button>
              </div>

              {saveError && (
                <p className="text-[13px] text-accent-text mt-2.5">{saveError}</p>
              )}
            </div>
          </div>

          <div className="mt-8">
            <p className="text-[13px] font-semibold text-ink mb-2.5">Ascolta su</p>
            <div className="flex flex-wrap gap-2">
              {platforms.map((p) => (
                <a
                  key={p.label}
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  className="tap rounded-pill bg-paper-sunk px-4 py-2 text-[13px] font-medium text-ink transition hover:bg-paper-deep"
                >
                  {p.label}
                </a>
              ))}
            </div>
          </div>

          <div className="mt-8 rounded bg-blue text-blue-ink px-5 sm:px-6 py-5">
            <AlbumInfoPanel album={album} open />
          </div>
        </div>
      </div>
    </div>
  );
}
