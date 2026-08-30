import { useState, useEffect } from "react";
import { saveAlbum, removeAlbum, isSaved } from "../../lib/library";
import { requireAuth } from "../../lib/auth";

export default function AlbumCard({ album, onFindSimilar, onOpenChat, compact = false }) {
  const [saved, setSaved] = useState(() => isSaved(album.artist, album.title));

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

  return (
    <div className={`album-card glass glass-lift rounded-2xl ${compact ? "p-4" : "p-5 sm:p-8"} flex flex-col gap-4 group relative`}>
      <div className="vinyl-peek" aria-hidden="true"></div>
      <div className="relative z-[1]">
        <div className="flex items-center gap-2 mb-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent bg-accent/10 px-2.5 py-1 rounded border border-accent/20">
            {album.genre}
          </span>
          <span className="font-mono text-xs text-zinc-400 font-medium">{album.year}</span>
        </div>
        <h3 className={`font-bold tracking-tight ${compact ? "text-xl" : "text-2xl sm:text-3xl"}`}>{album.title}</h3>
        <p className="text-base font-semibold text-accent mt-0.5">{album.artist}</p>
        {album.description && (
          <p className="text-sm text-zinc-300 mt-3 leading-relaxed border-l-2 border-accent/40 pl-3 italic">
            "{album.description}"
          </p>
        )}
      </div>

      <div className="relative z-[1] flex flex-col gap-3 mt-1 pt-3 border-t border-zinc-800/40">
        <div className="overflow-x-auto no-scrollbar py-1">
          <div className="flex items-center gap-2 whitespace-nowrap pr-4">
            {platforms.map((p) => (
              <a
                key={p.label}
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 bg-zinc-900/40 border border-zinc-800 hover:bg-zinc-800/80 rounded-lg px-3 py-2 text-xs font-medium transition shrink-0"
              >
                <i className={p.icon}></i> {p.label}
              </a>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <button
            onClick={() => onFindSimilar?.(album)}
            className="flex-1 text-xs font-medium bg-zinc-900/40 border border-accent/30 text-accent hover:bg-accent/10 rounded-lg px-3 py-2.5 transition flex items-center justify-center gap-1.5 min-w-[120px]"
          >
            <i className="fa-solid fa-wand-magic-sparkles"></i> Più come questo
          </button>
          <button
            onClick={() => onOpenChat?.(album)}
            className="flex-1 text-xs font-medium bg-zinc-900/40 border border-accent/30 text-accent hover:bg-accent/10 rounded-lg px-3 py-2.5 transition flex items-center justify-center gap-1.5 min-w-[100px]"
          >
            <i className="fa-solid fa-comment-dots"></i> Chiedi
          </button>
          <button
            onClick={toggleSave}
            className={`flex-1 text-xs font-medium rounded-lg px-3 py-2.5 transition flex items-center justify-center gap-1.5 min-w-[130px] ${
              saved
                ? "bg-white/6 border border-white/10 text-zinc-400"
                : "bg-accent/10 border border-accent/30 text-accent hover:bg-accent/15"
            }`}
          >
            <i className={`fa-solid ${saved ? "fa-check" : "fa-bookmark"}`}></i>
            {saved ? "Già in libreria" : "Salva in libreria"}
          </button>
        </div>
      </div>
    </div>
  );
}
