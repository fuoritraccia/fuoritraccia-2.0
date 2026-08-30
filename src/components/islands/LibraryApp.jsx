import { useState, useEffect, useMemo } from "react";
import { getLibrary, removeAlbum, libraryStats, distinctValues } from "../../lib/library";
import AlbumChat from "./AlbumChat";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

export default function LibraryApp() {
  const [albums, setAlbums] = useState([]);
  const [genreFilter, setGenreFilter] = useState("");
  const [artistFilter, setArtistFilter] = useState("");
  const [pickLoading, setPickLoading] = useState(false);
  const [pickError, setPickError] = useState("");
  const [chatAlbum, setChatAlbum] = useState(null);

  useEffect(() => {
    setAlbums(getLibrary());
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
  }

  async function pickFromLibrary() {
    setPickLoading(true);
    setPickError("");
    const sample = albums.slice(0, 80).map((a) => `${a.artist} - ${a.title} (${a.genre}, ${a.year})`).join("\n");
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
        (a) => a.artist.toLowerCase() === picked.artist?.toLowerCase() && a.title.toLowerCase() === picked.title?.toLowerCase()
      );
      setChatAlbum(match ? { ...match, description: picked.reason } : { artist: picked.artist, title: picked.title, description: picked.reason, genre: "", year: "" });
    } catch {
      setPickError("Non sono riuscito a scegliere ora. Riprova.");
    } finally {
      setPickLoading(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-6 pb-16 pt-6 sm:pt-10">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold">La tua libreria</h1>
        <span className="font-mono text-xs text-zinc-500">{stats.total} / 50 salvati</span>
      </div>

      <div className="h-1.5 bg-white/5 rounded-full overflow-hidden mb-5">
        <div className="h-full bg-accent transition-all" style={{ width: `${Math.min(100, (stats.total / 50) * 100)}%` }} />
      </div>

      <div className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-8 ${stats.unlocked ? "bg-accent/8 border-accent/25" : "bg-white/4 border-white/10"}`}>
        <p className="text-sm">
          {stats.unlocked
            ? "Soglia raggiunta — l'IA può scegliere tra i tuoi album salvati."
            : `Sblocca la scelta IA a 50 album (mancano ${stats.remaining}).`}
        </p>
        <button
          onClick={pickFromLibrary}
          disabled={!stats.unlocked || pickLoading}
          className="bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-ink font-semibold text-sm px-4 py-2.5 rounded-lg transition shrink-0"
        >
          {pickLoading ? "Sto scegliendo..." : "Fai scegliere all'IA"}
        </button>
      </div>
      {pickError && <p className="text-sm text-red-400 -mt-5 mb-6">{pickError}</p>}

      {albums.length === 0 ? (
        <p className="text-zinc-500 text-sm">Non hai ancora salvato nessun album. Vai su <a href="/scopri" className="text-accent underline">/scopri</a> per iniziare.</p>
      ) : (
        <>
          <div className="flex gap-2 flex-wrap mb-5">
            <select value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-full text-xs px-3 py-1.5 focus:outline-none">
              <option value="">Tutti i generi</option>
              {genres.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select value={artistFilter} onChange={(e) => setArtistFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-full text-xs px-3 py-1.5 focus:outline-none">
              <option value="">Tutti gli artisti</option>
              {artists.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>

          <div className="flex flex-col divide-y divide-white/5 border-t border-b border-white/5">
            {filtered.map((album) => (
              <div key={album.id} className="flex items-center gap-4 py-3 group">
                <span className="font-mono text-[10px] text-accent bg-accent/10 border border-accent/20 px-2 py-1 rounded w-24 text-center shrink-0 truncate">
                  {album.genre || "—"}
                </span>
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-semibold">{album.title}</span>
                  <span className="text-sm text-accent ml-2">{album.artist}</span>
                </div>
                <span className="font-mono text-xs text-zinc-500 shrink-0">{album.year}</span>
                <button
                  onClick={() => handleRemove(album)}
                  className="opacity-0 group-hover:opacity-100 transition text-zinc-500 hover:text-red-400 p-1 shrink-0"
                  aria-label="Rimuovi dalla libreria"
                >
                  <i className="fa-solid fa-trash text-xs"></i>
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {chatAlbum && <AlbumChat album={chatAlbum} onClose={() => setChatAlbum(null)} />}
    </div>
  );
}
