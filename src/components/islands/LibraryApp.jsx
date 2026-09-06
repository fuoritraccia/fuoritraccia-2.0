import { useState, useEffect, useMemo } from "react";
import { getLibrary, removeAlbum, libraryStats, distinctValues } from "../../lib/library";
import MediaCard, { openAlbum } from "./MediaCard";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

export default function LibraryApp() {
  const [albums, setAlbums] = useState([]);
  const [genreFilter, setGenreFilter] = useState("");
  const [artistFilter, setArtistFilter] = useState("");
  const [pickLoading, setPickLoading] = useState(false);
  const [pickError, setPickError] = useState("");

  useEffect(() => {
    setAlbums(getLibrary());
    function onFav() {
      setAlbums(getLibrary());
    }
    window.addEventListener("ft:favorite-changed", onFav);
    return () => window.removeEventListener("ft:favorite-changed", onFav);
  }, []);

  const stats = libraryStats(albums);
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

  async function pickFromLibrary() {
    setPickLoading(true);
    setPickError("");
    const sample = albums
      .slice(0, 80)
      .map((a) => `${a.artist} - ${a.title} (${a.genre}, ${a.year})`)
      .join("\n");
    const prompt = `Questi sono gli album salvati dall'utente nella sua libreria FUORITRACCIA:\n${sample}\n\nScegline UNO adatto per un ascolto adesso, con un pizzico di varietà rispetto alle scelte più ovvie. Rispondi ESCLUSIVAMENTE con un JSON: {"artist":"...","title":"...","reason":"una frase sul perché adesso"}`;

    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GEMINI_MODEL,
          payload: {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
          },
        }),
      });
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      const clean = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
      const picked = JSON.parse(clean);
      const match = albums.find(
        (a) =>
          a.artist.toLowerCase() === picked.artist?.toLowerCase() &&
          a.title.toLowerCase() === picked.title?.toLowerCase()
      );
      openAlbum(
        match
          ? { ...match, description: picked.reason }
          : { artist: picked.artist, title: picked.title, description: picked.reason, genre: "", year: "" }
      );
    } catch {
      setPickError("Non sono riuscito a scegliere ora. Riprova.");
    } finally {
      setPickLoading(false);
    }
  }

  if (albums.length === 0) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
        <p className="text-ink font-semibold">Non hai ancora salvato nessun disco</p>
        <p className="text-sm text-ink-muted mt-1.5">
          Gli album che salvi durante la scoperta li ritrovi qui.
        </p>
        <a
          href="/scopri"
          className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
        >
          Vai a Scopri
        </a>
      </div>
    );
  }

  return (
    <div>
      <div className="rounded bg-paper-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <p className="text-sm text-ink">
            {stats.unlocked
              ? "Puoi far scegliere un disco tra i tuoi salvati."
              : `Sblocchi "Scegli per me" a 50 salvati — ne mancano ${stats.remaining}.`}
          </p>
          <div className="h-1.5 bg-paper-sunk rounded-full overflow-hidden mt-2 max-w-xs">
            <div
              className="h-full bg-accent"
              style={{ width: `${Math.min(100, (stats.total / 50) * 100)}%` }}
            />
          </div>
        </div>
        <button
          onClick={pickFromLibrary}
          disabled={!stats.unlocked || pickLoading}
          className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2.5 disabled:opacity-40 shrink-0"
        >
          {pickLoading ? "Sto scegliendo…" : "Scegli per me"}
        </button>
      </div>
      {pickError && <p className="text-sm text-accent-text -mt-3 mb-5">{pickError}</p>}

      <div className="flex gap-2 flex-wrap mb-5">
        <select
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-[13px] px-3.5 py-1.5 focus:outline-none"
        >
          <option value="">Tutti i generi</option>
          {genres.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select
          value={artistFilter}
          onChange={(e) => setArtistFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-[13px] px-3.5 py-1.5 focus:outline-none"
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
          />
        ))}
      </div>
    </div>
  );
}
