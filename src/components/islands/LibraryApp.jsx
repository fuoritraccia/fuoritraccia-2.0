import { useState, useEffect, useMemo } from "react";
import { getLibrary, removeAlbum, distinctValues } from "../../lib/library";
import MediaCard from "./MediaCard";
import LibrarySearchAdd from "./LibrarySearchAdd";

export default function LibraryApp() {
  const [albums, setAlbums] = useState([]);
  const [genreFilter, setGenreFilter] = useState("");
  const [artistFilter, setArtistFilter] = useState("");

  useEffect(() => {
    setAlbums(getLibrary());
    function onFav() {
      setAlbums(getLibrary());
    }
    window.addEventListener("ft:favorite-changed", onFav);
    return () => window.removeEventListener("ft:favorite-changed", onFav);
  }, []);

  const genres = useMemo(() => distinctValues(albums, "genre"), [albums]);
  const artists = useMemo(() => distinctValues(albums, "artist"), [albums]);

  const filtered = albums
    .filter((a) => !genreFilter || a.genre === genreFilter)
    .filter((a) => !artistFilter || a.artist === artistFilter)
    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));

  function handleRemove(album) {
    setAlbums(removeAlbum(album.artist, album.title));
    window.dispatchEvent(
      new CustomEvent("ft:favorite-changed", {
        detail: { artist: album.artist, title: album.title, saved: false },
      })
    );
  }

  if (albums.length === 0) {
    return (
      <div>
        <LibrarySearchAdd />
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
          <p className="text-ink font-semibold">Non hai ancora salvato nessun disco</p>
          <p className="text-sm text-ink-muted mt-1.5">
            Cerca un album qui sopra per aggiungerlo, oppure scoprine di nuovi.
          </p>
          <a
            href="/scopri"
            className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
          >
            Vai a Scopri
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <LibrarySearchAdd />

      <div className="rounded bg-paper-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <p className="text-sm text-ink-body max-w-prose">
          Non sai cosa ascoltare? Fai scegliere un disco tra i tuoi salvati, per atmosfera.
        </p>
        <a
          href="/scopri?source=favorites"
          className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2.5 shrink-0 text-center"
        >
          Scegli per me
        </a>
      </div>

      <div className="flex gap-2 flex-wrap mb-5">
        <select
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-base px-3 py-1 focus:outline-none"
        >
          <option value="">Tutti i generi</option>
          {genres.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select
          value={artistFilter}
          onChange={(e) => setArtistFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-base px-3 py-1 focus:outline-none"
        >
          <option value="">Tutti gli artisti</option>
          {artists.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
        {filtered.map((album, i) => (
          <MediaCard
            key={album.id}
            album={album}
            subtitle={album.artist}
            coverIndex={i}
            onRemove={handleRemove}
            removeLabel={`Togli ${album.title} dai preferiti`}
          />
        ))}
      </div>
    </div>
  );
}
