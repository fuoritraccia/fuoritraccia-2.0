import { useState, useEffect, useId, useRef } from "react";
import { saveAlbum, removeAlbum, isSaved } from "../../lib/library";
import { requireAuth } from "../../lib/auth";
import AlbumInfoPanel from "./AlbumInfoPanel";

const COVER_TINTS = ["bg-cover-rust", "bg-cover-pine", "bg-cover-plum"];
const TILTS = ["-rotate-[0.3deg]", "rotate-[0.25deg]", "-rotate-[0.15deg]"];

/**
 * Copertina di una card risultato. Il contenitore ha aspect ratio fisso: la
 * card compare subito col placeholder e l'immagine (se trovata) arriva dopo,
 * senza layout shift. La risoluzione avviene sempre lato server, dalla funzione
 * Netlify `cover` — il browser non contatta mai iTunes/MusicBrainz direttamente,
 * e il modello IA non genera mai URL di immagini.
 */
function AlbumCover({ artist, title, tint, index = 0 }) {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    if (!artist || !title) return;
    let alive = true;
    const ctrl = new AbortController();
    // scaglionamento: evita 3 richieste simultanee (e i burst verso MusicBrainz)
    const delay = setTimeout(() => {
      const url = `/.netlify/functions/cover?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`;
      fetch(url, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (alive && d && d.cover_url) setSrc(d.cover_url);
        })
        .catch(() => {
          /* nessuna copertina: resta il placeholder */
        });
    }, index * 350);

    return () => {
      alive = false;
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [artist, title, index]);

  return (
    <div
      className={`relative aspect-square border border-ink overflow-hidden ${src ? "bg-paper-deep" : `bg-cover-lines ${tint}`}`}
    >
      {src ? (
        <img
          src={src}
          alt={`Copertina di ${title} — ${artist}`}
          loading="lazy"
          decoding="async"
          onError={() => setSrc(null)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <span className="absolute bottom-3 left-3 font-mono text-[9.5px] uppercase tracking-[0.1em] text-paper/80">
          copertina 1200²
        </span>
      )}
    </div>
  );
}

export default function AlbumCard({
  album,
  onFindSimilar,
  expanded = false,
  onToggle,
  compact = false,
  index = 0,
}) {
  const [saved, setSaved] = useState(() => isSaved(album.artist, album.title));
  const [infoOpen, setInfoOpen] = useState(false);
  const panelId = useId();
  const infoId = useId();
  const infoWrapRef = useRef(null);

  // Nei risultati il pannello "i" segue lo stato coordinato `expanded` (una card
  // aperta per volta). Nella vetrina compatta serve ancora il tap sul "i".
  const infoPanelOpen = compact ? expanded && infoOpen : expanded;

  // I contenuti del pannello "i" non devono essere focalizzabili quando è chiuso
  useEffect(() => {
    const el = infoWrapRef.current;
    if (el) el.inert = !infoPanelOpen;
  }, [infoPanelOpen]);

  // Sincronizza lo stato se il salvataggio avviene altrove (es. ripresa
  // automatica dopo il login gestita da AuthBridge).
  useEffect(() => {
    function onFavoriteChanged(e) {
      const d = e.detail || {};
      if (
        d.artist?.toLowerCase() === album.artist.toLowerCase() &&
        d.title?.toLowerCase() === album.title.toLowerCase()
      ) {
        setSaved(Boolean(d.saved));
      }
    }
    window.addEventListener("ft:favorite-changed", onFavoriteChanged);
    return () => window.removeEventListener("ft:favorite-changed", onFavoriteChanged);
  }, [album.artist, album.title]);

  const queryEnc = encodeURIComponent(`${album.artist} ${album.title}`);

  const platforms = [
    { label: "Spotify", url: `https://open.spotify.com/search/${queryEnc}` },
    { label: "Apple Music", url: `https://music.apple.com/search?term=${queryEnc}` },
    { label: "Amazon Music", url: `https://music.amazon.com/search/${queryEnc}` },
    { label: "YouTube", url: `https://www.youtube.com/results?search_query=${queryEnc}` },
  ];

  function toggleSave() {
    if (saved) {
      removeAlbum(album.artist, album.title);
      setSaved(false);
      return;
    }
    // Se non loggato: AuthBridge apre il modale, memorizza l'intento e
    // completa il salvataggio da solo dopo il login.
    requireAuth({
      type: "save-favorite",
      payload: {
        artist: album.artist,
        title: album.title,
        genre: album.genre || "",
        year: album.year || "",
        description: album.description || "",
      },
      run: () => {
        saveAlbum(album);
        setSaved(true);
      },
    });
  }

  function handleToggleKey(e) {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      onToggle?.();
    }
  }

  // ----------------------------------------------------------------
  // VETRINA "In evidenza adesso" — card compatta con disclosure
  // ----------------------------------------------------------------
  if (compact) {
    return (
      <div className="bg-paper-card border border-ink shadow-card-sm p-4 flex flex-col">
        <div
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => onToggle?.()}
          onKeyDown={handleToggleKey}
          className="cursor-pointer select-none"
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent-text">{album.genre}</span>
            <span className="font-mono text-[10px] text-ink-muted">{album.year}</span>
            <span
              aria-hidden="true"
              className={`ml-auto text-xs transition-transform duration-300 ${expanded ? "rotate-180 text-accent-text" : "text-ink-muted"}`}
            >▾</span>
          </div>
          <h3 className="font-black text-xl [font-stretch:110%] leading-tight mt-1.5">{album.title}</h3>
          <p className="font-medium text-ink-secondary mt-0.5">{album.artist}</p>
          {album.description && (
            <p className="text-[13px] text-ink-body leading-snug mt-2.5 border-l-2 border-accent pl-3">{album.description}</p>
          )}
        </div>

        <div id={panelId} className={`card-accordion ${expanded ? "is-open" : ""}`} aria-hidden={!expanded}>
          <div className="card-accordion__inner">
            <div
              className={`flex flex-col gap-3 mt-4 pt-3 border-t border-rule-soft transition-opacity duration-200 ${expanded ? "opacity-100 delay-150" : "opacity-0"}`}
            >
              <div className="flex flex-wrap gap-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                {platforms.map((p) => (
                  <a
                    key={p.label}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    tabIndex={expanded ? 0 : -1}
                    className="tap border border-ink px-2 py-1 transition hover:bg-ink hover:text-paper"
                  >
                    {p.label} ↗
                  </a>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap font-mono text-[11px] uppercase tracking-[0.12em]">
                <button
                  onClick={() => onFindSimilar?.(album)}
                  tabIndex={expanded ? 0 : -1}
                  className="tap border border-ink px-3 py-2 transition hover:bg-ink hover:text-paper"
                >
                  Più come questo
                </button>
                <button
                  onClick={toggleSave}
                  tabIndex={expanded ? 0 : -1}
                  className={`tap border border-ink px-3 py-2 transition ${saved ? "bg-ink text-paper" : "bg-accent text-accent-ink hover:bg-accent-hover"}`}
                >
                  {saved ? "Salvato" : "Salva"}
                </button>
                <button
                  onClick={() => setInfoOpen((o) => !o)}
                  tabIndex={expanded ? 0 : -1}
                  aria-label="Approfondimento e chat su questo album"
                  aria-expanded={infoOpen}
                  aria-controls={infoId}
                  className={`tap border px-3 py-2 transition ${infoOpen ? "bg-blue text-paper border-blue" : "border-ink hover:bg-ink hover:text-paper"}`}
                >
                  i · {infoOpen ? "aperto" : "approfondisci"}
                </button>
              </div>

              <div id={infoId} className={`card-accordion ${infoOpen ? "is-open" : ""}`}>
                <div className="card-accordion__inner">
                  <div className="bg-blue text-blue-ink border border-ink p-4 mt-1" ref={infoWrapRef}>
                    <AlbumInfoPanel album={album} open={infoPanelOpen} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // RISULTATI — riga editoriale a tre colonne
  // ----------------------------------------------------------------
  const tilt = TILTS[index % 3];
  const coverTint = COVER_TINTS[index % 3];
  const n = String(index + 1).padStart(2, "0");

  return (
    <div className={`relative bg-paper-card border border-ink shadow-card ${tilt}`}>
      <div className="p-5 sm:py-[26px] sm:px-[30px] grid gap-6 lg:gap-8 lg:grid-cols-[184px_minmax(0,1fr)_208px]">
        {/* col 1 — copertina (placeholder subito, immagine async) */}
        <div>
          <AlbumCover artist={album.artist} title={album.title} tint={coverTint} index={index} />
          <div className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted">
            {n} / 03 · FT-R/{index + 1}
          </div>
        </div>

        {/* col 2 — testo + azioni */}
        <div className="min-w-0">
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent-text">
            {[album.genre, album.year].filter(Boolean).join(" · ")}
          </div>
          <h3 className="font-black text-[24px] sm:text-album [font-stretch:112%] [text-wrap:pretty] leading-none mt-3">
            {album.title}
          </h3>
          <p className="text-[17px] sm:text-[19px] font-medium text-ink-secondary mt-2">{album.artist}</p>
          {album.description && (
            <p className="text-[14.5px] sm:text-[15.5px] leading-relaxed text-ink-body mt-4 max-w-prose">
              {album.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mt-5 font-mono text-[11px] uppercase tracking-[0.12em]">
            <button
              onClick={toggleSave}
              className={`tap border border-ink px-3 py-2 transition ${saved ? "bg-ink text-paper" : "bg-accent text-accent-ink hover:bg-accent-hover"}`}
            >
              {saved ? "Salvato" : "Salva"}
            </button>
            <button
              onClick={() => onFindSimilar?.(album)}
              className="tap border border-ink px-3 py-2 transition hover:bg-ink hover:text-paper"
            >
              Più come questo
            </button>
            <button
              onClick={() => onToggle?.()}
              aria-expanded={expanded}
              aria-controls={panelId}
              className={`tap border px-3 py-2 transition ${expanded ? "bg-blue text-paper border-blue" : "border-ink hover:bg-ink hover:text-paper"}`}
            >
              i · {expanded ? "aperto" : "approfondisci"}
            </button>
          </div>
        </div>

        {/* col 3 — scheda: bottoni "Ascolta" */}
        <div className="border-t border-ink/25 pt-4 lg:border-t-0 lg:border-l lg:border-ink/25 lg:pl-6 lg:pt-0">
          <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink mb-2.5">Ascolta</div>
          <div className="flex flex-col gap-2">
            {platforms.map((p) => (
              <a
                key={p.label}
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className="tap group flex items-center justify-between gap-2 border border-ink px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-ink transition hover:bg-ink hover:text-paper active:bg-ink active:text-paper"
              >
                <span>{p.label}</span>
                <span aria-hidden="true" className="text-ink-muted transition group-hover:text-paper">↗</span>
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* collage — timbro sulla prima, etichetta sulla terza, niente sulla
          seconda; nascosto quando la card è aperta */}
      {index === 0 && !expanded && (
        <span
          aria-hidden="true"
          className="hidden sm:flex flex-col absolute right-[-10px] top-[-18px] z-[2] w-[104px] h-[104px] border-strong border-accent-text rounded-full -rotate-[9deg] items-center justify-center text-center bg-paper/75"
        >
          <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] leading-tight text-accent-text">
            Verificato<br />Discogs<br />—<br />FT
          </span>
        </span>
      )}
      {index === 2 && !expanded && (
        <span
          aria-hidden="true"
          className="hidden sm:block absolute left-[-14px] bottom-6 z-[2] px-3.5 py-1.5 bg-mustard border border-ink -rotate-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-ink"
        >
          difficile · consigliato
        </span>
      )}

      {/* PANNELLO APPROFONDIMENTO — blu, fisarmonica (una card aperta per volta) */}
      <div id={panelId} className={`card-accordion ${expanded ? "is-open" : ""}`} aria-hidden={!expanded}>
        <div className="card-accordion__inner">
          <div className="border-t border-ink bg-blue text-blue-ink px-5 sm:px-[30px] py-6" ref={infoWrapRef}>
            <AlbumInfoPanel album={album} open={infoPanelOpen} />
          </div>
        </div>
      </div>
    </div>
  );
}
