import { useEffect, useRef, useState } from "react";
import { addFavorite, removeFavorite, isSavedIn } from "../../lib/library";
import { requireAuth, canSave } from "../../lib/auth";
import { getSpotifyConnection, playAlbum } from "../../lib/spotify";
import { MOSTRA_PLAY_SPOTIFY } from "../../data/features";
import { getSettings } from "../../lib/settings";
import { STREAMING } from "../../data/streaming";
import { useAuth } from "../../hooks/useAuth";
import { useFavorites } from "../../hooks/useFavorites";
import AlbumCover from "./AlbumCover";
import AlbumInfoPanel from "./AlbumInfoPanel";

// Messaggi per i codici che api/spotify/play.js puo' restituire. Stesso
// criterio di ProfilePanel: all'utente una frase, il codice resta nei log.
const PLAY_ERRORI = {
  not_connected: "Collega Spotify dal Profilo per usare questa funzione",
  no_active_device: "Apri Spotify su un dispositivo per avviare la riproduzione",
  token_expired: "Il collegamento Spotify è scaduto, ricollegalo dal Profilo",
  premium_required: "Serve Spotify Premium per controllare la riproduzione",
  album_not_found: "Non trovo questo disco su Spotify",
  unauthorized: "Devi accedere per usare questa funzione",
};

/**
 * Il bottone "Riproduci su Spotify" compare solo se la piattaforma preferita
 * e' Spotify o non e' stata scelta. Oggi e' sempre il secondo caso: la scelta
 * in SettingsPanel e' un placeholder (bottoni `disabled`) e `settings.js`
 * persiste soltanto `lang`, scartando ogni altra chiave. Si legge comunque da
 * li' invece di inventare uno stato parallelo, cosi' il giorno in cui la
 * preferenza diventera' reale questo codice funzionera' senza modifiche.
 */
function spotifyPreferito() {
  try {
    const scelta = getSettings().streaming;
    return !scelta || scelta === "Spotify";
  } catch {
    return true;
  }
}

/**
 * I link "Apri su" — portano FUORI dal sito, a differenza del tasto
 * "Riproduci su Spotify" qui sotto, che fa partire l'audio senza uscire.
 * Con una piattaforma preferita se ne mostra UNA SOLA:
 * chi ha gia' deciso dove ascolta non ha bisogno di vedere le altre cinque,
 * e la scheda resta pulita. Senza preferenza si mostrano tutte.
 *
 * Il `.length ? : ` non e' scaramanzia: se un giorno una piattaforma sparisse
 * da `data/streaming.js` restando salvata nelle preferenze di qualcuno, senza
 * quel fallback la sezione sarebbe vuota invece che completa.
 */
function platformsFor(album) {
  const q = encodeURIComponent(`${album.artist} ${album.title}`);
  const scelta = getSettings().streaming;
  const filtrate = scelta ? STREAMING.filter((p) => p.label === scelta) : STREAMING;
  const elenco = filtrate.length ? filtrate : STREAMING;
  return elenco.map((p) => ({ label: p.label, url: p.url(q) }));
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
  const [spotifyOn, setSpotifyOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playMsg, setPlayMsg] = useState(null); // { type, message }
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

  // Collegamento Spotify: si rilegge all'apertura, ma la cache in lib/spotify
  // evita di interrogare il database a ogni volta che si apre una card.
  useEffect(() => {
    // Da flag spento non si interroga nemmeno: era una lettura su Supabase
    // per un bottone che non compare.
    if (!MOSTRA_PLAY_SPOTIFY || !album || !user) {
      setSpotifyOn(false);
      return;
    }
    let vivo = true;
    setPlayMsg(null);
    getSpotifyConnection()
      .then((c) => {
        if (vivo) setSpotifyOn(Boolean(c.connected));
      })
      .catch(() => {
        if (vivo) setSpotifyOn(false);
      });
    return () => {
      vivo = false;
    };
  }, [album, user?.id]);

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

  async function riproduci() {
    if (playing) return;
    setPlaying(true);
    setPlayMsg(null);
    try {
      await playAlbum({ artist: album.artist, title: album.title });
      setPlayMsg({ type: "success", message: `In riproduzione: ${album.title}` });
    } catch (err) {
      setPlayMsg({
        type: "error",
        message: PLAY_ERRORI[err?.code] || "Riproduzione non riuscita, riprova",
      });
      if (err?.code === "not_connected" || err?.code === "token_expired") setSpotifyOn(false);
    } finally {
      setPlaying(false);
    }
  }

  const mostraPlay = MOSTRA_PLAY_SPOTIFY && spotifyOn && !authLoading && spotifyPreferito();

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
            <p className="text-[13px] font-semibold text-ink mb-2.5">Apri su</p>
            {/* Riga a scorrimento, stesso pattern di ChipRow in ScopriApp: i
                margini negativi la fanno arrivare fino al bordo del pannello e
                il padding interno li compensa, così si capisce che continua
                oltre invece di sembrare troncata. `-mx-5 sm:-mx-8` ricalca il
                padding del contenitore (`px-5 sm:px-8`): se quello cambia,
                vanno cambiati insieme. Il fade di `.row-fade` sfuma su
                `--ft-paper`, che è il fondo di questo pannello. */}
            <div className="row-fade -mx-5 sm:-mx-8">
              <div className="row-scroll px-5 sm:px-8 pb-1" style={{ gap: 8 }}>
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
          </div>

          {mostraPlay && (
            <div className="mt-8">
              <button
                onClick={riproduci}
                disabled={playing}
                aria-busy={playing}
                className={`tap rounded-pill text-sm font-semibold px-5 py-2.5 ${
                  playing
                    ? "bg-paper-sunk text-ink-muted cursor-not-allowed"
                    : "bg-accent text-accent-ink hover:bg-accent-hover"
                }`}
              >
                {playing ? "Avvio…" : "Riproduci su Spotify"}
              </button>
            </div>
          )}

          {playMsg && (
            <p
              aria-live="polite"
              className={`text-[13px] mt-2.5 ${
                playMsg.type === "success" ? "text-ink font-medium" : "text-accent-text"
              }`}
            >
              {playMsg.message}
            </p>
          )}

          <div className="mt-8 rounded bg-blue text-blue-ink px-5 sm:px-6 py-5">
            <AlbumInfoPanel album={album} open />
          </div>
        </div>
      </div>
    </div>
  );
}
