import { useState, useEffect } from "react";
import AlbumCard from "./AlbumCard";
import AlbumChat from "./AlbumChat";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const ATMOSPHERES = [
  { emoji: "⚡", label: "Carica", prompt: "Musica ad alto ritmo, adrenalinica ed energizzante. Rock, Metal, Punk, Hip-Hop tirato, Elettronica spinta o Pop ritmato." },
  { emoji: "🛋️", label: "Calma", prompt: "Musica morbida, avvolgente, acustica o soffusa. Neo-Soul, Jazz serale, Folk acustico, Lo-Fi, R&B o Slow Pop." },
  { emoji: "☕", label: "Focus", prompt: "Musica strumentale, ipnotica o priva di parti vocali invasive. Ambient, Post-Rock, Classica contemporanea, Minimal Techno o Lo-Fi Beats." },
  { emoji: "🍹", label: "Allegria", prompt: "Groove travolgenti, ritmi ballabili e sonorità solari. House, Funk, Nu-Disco, Pop radiofonico, Reggaeton o Latin Groove." },
  { emoji: "🌌", label: "Introspezione", prompt: "Musica espansiva e immersiva, viaggi sonori mentali, atmosfere psichedeliche o progressive, testi filosofici o onirici. Prog rock, psichedelia, space rock, art rock — pensa a un ascolto ad occhi chiusi, non a una canzone di sottofondo." },
  { emoji: "🎲", label: "Stupiscimi", prompt: "Sorprendimi con un genere o un'epoca inaspettata, lontana dal mainstream. Qualcosa di eclettico, imprevedibile, fuori dagli schemi soliti — un disco che difficilmente avrei scoperto da solo." },
];

const RESPONSE_SCHEMA_HINT = `Rispondi ESCLUSIVAMENTE con un JSON valido nel formato:
{"albums":[{"artist":"...","title":"...","genre":"...","year":"....","description":"una frase evocativa"}]}
Esattamente 3 album reali e verificabili, mai singoli, mai brani sciolti.`;

export default function SearchApp() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const [chatAlbum, setChatAlbum] = useState(null);
  const [expandedKey, setExpandedKey] = useState(null); // card espansa (una sola per volta)

  // Se arriviamo da /generi/[slug] con un mood pre-impostato, lanciamo subito la ricerca
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mood = params.get("mood");
    if (mood) runSearch(mood);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runSearch(promptText) {
    if (!promptText.trim()) return;
    setLoading(true);
    setError("");
    setResults(null);
    setExpandedKey(null); // i nuovi risultati partono tutti chiusi

    const prompt = `Un utente cerca musica descrivendo cosi il suo mood/richiesta: "${promptText}".\n${RESPONSE_SCHEMA_HINT}`;

    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GEMINI_MODEL,
          payload: {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          },
        }),
      });
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error("Risposta vuota");
      const clean = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(clean);
      if (!parsed.albums || parsed.albums.length === 0) {
        setError("Nessun album verificato trovato per questa ricerca. Prova a riformulare.");
      } else {
        setResults(parsed.albums);
      }
    } catch {
      setError("Qualcosa è andato storto nella ricerca. Riprova tra poco.");
    } finally {
      setLoading(false);
    }
  }

  function findSimilar(album) {
    runSearch(`Album simili a "${album.title}" di ${album.artist}, stesso genere/atmosfera ma dischi diversi.`);
  }

  return (
    <div className="max-w-5xl mx-auto px-6 pb-16 pt-6 sm:pt-10">
      <div className="w-full max-w-2xl mx-auto relative">
        <i className="fa-solid fa-magnifying-glass absolute left-6 top-1/2 -translate-y-1/2 text-zinc-400 z-10"></i>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && runSearch(query)}
          placeholder="Cosa stai cercando?"
          className="glass w-full rounded-full py-5 pl-14 pr-6 placeholder-zinc-500 focus:outline-none focus:border-accent focus:bg-white/10 transition shadow-lg text-lg"
        />
      </div>

      <p className="text-center text-xs font-semibold text-zinc-500 uppercase tracking-widest mt-10 mb-6">
        Oppure scegli un'atmosfera
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 max-w-5xl mx-auto">
        {ATMOSPHERES.map((a) => (
          <button
            key={a.label}
            onClick={() => runSearch(a.prompt)}
            className="glass rounded-2xl p-6 flex flex-col items-center justify-center gap-3 hover:-translate-y-1 transition"
          >
            <span className="text-4xl">{a.emoji}</span>
            <span className="font-semibold text-lg">{a.label}</span>
          </button>
        ))}
      </div>

      {loading && (
        <div className="mt-14 text-center text-zinc-400 text-sm">
          <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Verifica album in corso...
        </div>
      )}

      {error && <p className="mt-10 text-center text-sm text-red-400">{error}</p>}

      {results && (
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 items-start">
          {results.map((album) => {
            const key = `${album.artist}-${album.title}`;
            return (
              <AlbumCard
                key={key}
                album={album}
                expanded={expandedKey === key}
                onToggle={() => setExpandedKey((k) => (k === key ? null : key))}
                onFindSimilar={findSimilar}
                onOpenChat={setChatAlbum}
              />
            );
          })}
        </div>
      )}

      {chatAlbum && <AlbumChat album={chatAlbum} onClose={() => setChatAlbum(null)} />}
    </div>
  );
}
