import { useEffect, useState } from "react";
import { getLibrary, libraryStats } from "../../lib/library";

export default function LibraryTeaser() {
  const [albums, setAlbums] = useState([]);

  useEffect(() => {
    setAlbums(getLibrary());
  }, []);

  const stats = libraryStats(albums);
  const recent = [...albums].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt)).slice(0, 4);

  if (albums.length === 0) {
    return (
      <div className="bg-ink border-t border-white/5 py-11 px-6">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className="text-xl font-bold mb-2">La tua libreria</h2>
          <p className="text-sm text-zinc-500 mb-5">Salva gli album che scopri e costruisci una libreria ordinata, senza algoritmi che decidono per te.</p>
          <a href="/scopri" className="inline-block bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-xl transition">
            Inizia a cercare
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-ink border-t border-white/5 py-11 px-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-xl font-bold">La tua libreria</h2>
          <span className="font-mono text-xs text-zinc-500">{stats.total} / 50 salvati</span>
        </div>
        <div className="h-1.5 bg-white/5 rounded-full overflow-hidden mb-5">
          <div className="h-full bg-accent" style={{ width: `${Math.min(100, (stats.total / 50) * 100)}%` }} />
        </div>
        <div className="flex gap-3 overflow-x-auto no-scrollbar">
          {recent.map((a) => (
            <div key={a.id} className="bg-white/4 border border-white/8 rounded-xl p-3.5 w-36 shrink-0">
              <span className="font-mono text-[9px] text-accent">{a.genre?.toUpperCase()}</span>
              <p className="text-sm font-bold mt-1 truncate">{a.title}</p>
              <p className="text-xs text-accent truncate">{a.artist}</p>
            </div>
          ))}
          <a href="/libreria" className="flex items-center justify-center border border-dashed border-white/15 rounded-xl w-36 shrink-0 text-xs text-zinc-500 hover:text-zinc-300 hover:border-white/25 transition text-center px-2">
            {stats.unlocked ? "Vai alla libreria" : `Mancano ${stats.remaining} per sbloccare l'IA`}
          </a>
        </div>
      </div>
    </div>
  );
}
