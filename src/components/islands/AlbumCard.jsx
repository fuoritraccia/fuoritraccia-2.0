import { useState, useEffect, useId, useRef } from "react";
import { saveAlbum, removeAlbum, isSaved } from "../../lib/library";
import { requireAuth } from "../../lib/auth";
import AlbumInfoPanel from "./AlbumInfoPanel";

export default function AlbumCard({
  album,
  onFindSimilar,
  expanded = false,
  onToggle,
  compact = false,
}) {
  const [saved, setSaved] = useState(() => isSaved(album.artist, album.title));
  const [infoOpen, setInfoOpen] = useState(false);
  const panelId = useId();
  const infoId = useId();
  const infoWrapRef = useRef(null);

  // I contenuti del pannello "i" non devono essere focalizzabili quando è chiuso
  useEffect(() => {
    const el = infoWrapRef.current;
    if (el) el.inert = !(infoOpen && expanded);
  }, [infoOpen, expanded]);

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
    { label: "Spotify", icon: "fa-brands fa-spotify text-green-500", url: `https://open.spotify.com/search/${queryEnc}` },
    { label: "Apple Music", icon: "fa-brands fa-apple", url: `https://music.apple.com/search?term=${queryEnc}` },
    { label: "YouTube", icon: "fa-brands fa-youtube text-red-500", url: `https://www.youtube.com/results?search_query=${queryEnc}` },
    { label: "Amazon", icon: "fa-brands fa-amazon text-amber-500", url: `https://music.amazon.com/search/${queryEnc}` },
    { label: "Tidal", icon: "fa-solid fa-water text-cyan-400", url: `https://tidal.com/browse/search?q=${queryEnc}` },
    { label: "SoundCloud", icon: "fa-brands fa-soundcloud text-orange-500", url: `https://soundcloud.com/search?q=${queryEnc}` },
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

  return (
    <div
      className={`album-card glass ${expanded ? "" : "glass-lift"} rounded-2xl ${
        compact ? "p-4" : "p-5 sm:p-8"
      } flex flex-col group relative transition-transform duration-150 ${
        expanded ? "" : "active:scale-[.99]"
      }`}
    >
      <div className="vinyl-peek" aria-hidden="true"></div>

      {/* Vista base: unica zona cliccabile (apre/chiude la card) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => onToggle?.()}
        onKeyDown={handleToggleKey}
        className="relative z-[1] cursor-pointer select-none"
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent bg-accent/10 px-2.5 py-1 rounded border border-accent/20">
            {album.genre}
          </span>
          <span className="font-mono text-xs text-zinc-400 font-medium">{album.year}</span>
          <i
            className={`fa-solid fa-chevron-down ml-auto text-xs transition-transform duration-300 ${
              expanded ? "rotate-180 text-accent" : "text-zinc-500"
            }`}
            aria-hidden="true"
          ></i>
        </div>
        <h3 className={`font-bold tracking-tight ${compact ? "text-xl" : "text-2xl sm:text-3xl"}`}>
          {album.title}
        </h3>
        <p className="text-base font-semibold text-accent mt-0.5">{album.artist}</p>
        {album.description && (
          <p className="text-sm text-zinc-300 mt-3 leading-relaxed border-l-2 border-accent/40 pl-3 italic">
            "{album.description}"
          </p>
        )}
      </div>

      {/* Pannello espandibile: gli stessi pulsanti di prima, rivelati con
          una transizione fluida sull'altezza (grid-template-rows 0fr -> 1fr). */}
      <div id={panelId} className={`card-accordion ${expanded ? "is-open" : ""}`} aria-hidden={!expanded}>
        <div className="card-accordion__inner">
          <div
            className={`relative z-[1] flex flex-col gap-3 mt-4 pt-3 border-t border-zinc-800/40 transition-opacity duration-200 ${
              expanded ? "opacity-100 delay-150" : "opacity-0"
            }`}
          >
            <div className="overflow-x-auto no-scrollbar py-1">
              <div className="flex items-center gap-2 whitespace-nowrap pr-4">
                {platforms.map((p) => (
                  <a
                    key={p.label}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    tabIndex={expanded ? 0 : -1}
                    className="tap flex items-center gap-1.5 bg-zinc-900/40 border border-zinc-800 hover:bg-zinc-800/80 rounded-lg px-3 py-2 text-xs font-medium transition shrink-0"
                  >
                    <i className={p.icon}></i> {p.label}
                  </a>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <button
                onClick={() => onFindSimilar?.(album)}
                tabIndex={expanded ? 0 : -1}
                className="tap flex-1 text-xs font-medium bg-zinc-900/40 border border-accent/30 text-accent hover:bg-accent/10 rounded-lg px-3 py-2.5 transition flex items-center justify-center gap-1.5 min-w-[120px]"
              >
                <i className="fa-solid fa-wand-magic-sparkles"></i> Più come questo
              </button>
              <button
                onClick={toggleSave}
                tabIndex={expanded ? 0 : -1}
                className={`tap flex-1 text-xs font-medium rounded-lg px-3 py-2.5 transition flex items-center justify-center gap-1.5 min-w-[130px] ${
                  saved
                    ? "bg-white/6 border border-white/10 text-zinc-400"
                    : "bg-accent/10 border border-accent/30 text-accent hover:bg-accent/15"
                }`}
              >
                <i className={`fa-solid ${saved ? "fa-check" : "fa-bookmark"}`}></i>
                {saved ? "Già in libreria" : "Salva in libreria"}
              </button>
              <button
                onClick={() => setInfoOpen((o) => !o)}
                tabIndex={expanded ? 0 : -1}
                aria-label="Approfondimento e chat su questo album"
                aria-expanded={infoOpen}
                aria-controls={infoId}
                className={`tap shrink-0 w-11 h-[42px] rounded-lg border flex items-center justify-center text-sm transition ${
                  infoOpen
                    ? "bg-accent/15 border-accent/40 text-accent"
                    : "bg-zinc-900/40 border-accent/30 text-accent hover:bg-accent/10"
                }`}
              >
                <i className="fa-solid fa-circle-info"></i>
              </button>
            </div>

            {/* Pannello "i": approfondimento IA (lazy, on demand) + chat
                sull'album. Unica parte della card che genera chiamate IA. */}
            <div id={infoId} className={`card-accordion ${infoOpen ? "is-open" : ""}`}>
              <div className="card-accordion__inner" ref={infoWrapRef}>
                <AlbumInfoPanel album={album} open={infoOpen && expanded} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
