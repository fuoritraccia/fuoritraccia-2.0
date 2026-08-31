import { useState, useEffect, useRef, useCallback } from "react";
import AlbumCard from "./AlbumCard";
import { pickMonoliti } from "../../data/monoliti";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const ATMOSPHERES = [
  { emoji: "⚡", label: "Carica", prompt: "Musica ad alto ritmo, adrenalinica ed energizzante. Rock, Metal, Punk, Hip-Hop tirato, Elettronica spinta o Pop ritmato." },
  { emoji: "🛋️", label: "Rilassante", prompt: "Musica morbida, avvolgente, acustica o soffusa. Neo-Soul, Jazz serale, Folk acustico, Lo-Fi, R&B o Slow Pop." },
  { emoji: "🎧", label: "Concentrata", prompt: "Musica strumentale, ipnotica o priva di parti vocali invasive. Ambient, Post-Rock, Classica contemporanea, Minimal Techno o Lo-Fi Beats." },
  { emoji: "🍹", label: "Allegra", prompt: "Groove travolgenti, ritmi ballabili e sonorità solari. House, Funk, Nu-Disco, Pop radiofonico, Reggaeton o Latin Groove." },
  { emoji: "🌌", label: "Introspettiva", prompt: "Musica espansiva e immersiva, viaggi sonori mentali, atmosfere psichedeliche o progressive, testi filosofici o onirici. Prog rock, psichedelia, space rock, art rock — pensa a un ascolto ad occhi chiusi, non a una canzone di sottofondo." },
  { emoji: "🎲", label: "Stupiscimi", prompt: "Sorprendimi con un genere o un'epoca inaspettata, lontana dal mainstream. Qualcosa di eclettico, imprevedibile, fuori dagli schemi soliti — un disco che difficilmente avrei scoperto da solo." },
];

const RESPONSE_SCHEMA_HINT = `Rispondi ESCLUSIVAMENTE con un JSON valido nel formato:
{"albums":[{"artist":"...","title":"...","genre":"...","year":"....","description":"una frase evocativa"}],"subfilters":["...","..."]}
- "albums": esattamente 3 album reali e verificabili, mai singoli, mai brani sciolti.
- "subfilters": da 4 a 6 etichette BREVI (1-3 parole) per raffinare o variare QUESTA ricerca specifica:
  generi musicali più circoscritti o mood affini al contesto di partenza. Devono essere pertinenti a
  questa richiesta (non generici), diversi tra loro, senza nomi di artisti o album.`;

const MONOLITI_PROMPT_BASE =
  "i dischi più imprescindibili e fondamentali, i pilastri di ogni grande genere musicale";

function sanitizeSubfilters(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    if (typeof raw !== "string") continue;
    const s = raw.trim().replace(/^["'•\-\s]+/, "").replace(/["'\s]+$/, "");
    if (!s || s.length > 40) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= 6) break;
  }
  return out;
}

function slugify(s) {
  return (
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 48) || "risultati"
  );
}

export default function SearchApp() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const [subfilters, setSubfilters] = useState([]);
  const [activeLabel, setActiveLabel] = useState("");
  const [expandedKey, setExpandedKey] = useState(null);
  const [viewNonce, setViewNonce] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  const promptRef = useRef("");
  const reqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const scrollPendingRef = useRef(false);

  const hasResults = Array.isArray(results) && results.length > 0;
  const searchActive = hasResults || loading || error;

  const applyState = useCallback((ft) => {
    reqIdRef.current++;
    promptRef.current = ft.promptText || "";
    setLoading(false);
    setError("");
    setResults(ft.albums && ft.albums.length ? ft.albums : null);
    setSubfilters(ft.subfilters || []);
    setActiveLabel(ft.label || "");
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  const clearToStart = useCallback(() => {
    reqIdRef.current++;
    promptRef.current = "";
    setLoading(false);
    setError("");
    setResults(null);
    setSubfilters([]);
    setActiveLabel("");
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  function commitView({ promptText, label, albums, subs, url, histMode, extra = {} }) {
    promptRef.current = promptText;
    setResults(albums);
    setSubfilters(subs);
    setActiveLabel(label);
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
    setLoading(false);
    if (histMode !== "replace") scrollPendingRef.current = true;
    const entry = { ftSearch: { promptText, label, albums, subfilters: subs, ...extra } };
    if (histMode === "replace") window.history.replaceState(entry, "", url);
    else window.history.pushState(entry, "", url);
  }

  async function runSearch(promptText, { label = "", history: histMode = "push" } = {}) {
    if (!promptText || !promptText.trim()) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    setExpandedKey(null);

    const prompt = `Un utente cerca musica descrivendo così il suo mood/richiesta: "${promptText}".\n${RESPONSE_SCHEMA_HINT}`;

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
      if (reqId !== reqIdRef.current) return;

      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error("Risposta vuota");
      const clean = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(clean);

      if (!parsed.albums || parsed.albums.length === 0) {
        setError("Nessun album verificato trovato per questa ricerca. Prova a riformulare.");
        setLoading(false);
        return;
      }

      commitView({
        promptText,
        label: label || "",
        albums: parsed.albums,
        subs: sanitizeSubfilters(parsed.subfilters),
        url: `${window.location.pathname}?r=${slugify(label || promptText)}`,
        histMode,
      });
    } catch {
      if (reqId !== reqIdRef.current) return;
      setError("Qualcosa è andato storto nella ricerca. Riprova tra poco.");
      setLoading(false);
    }
  }

  // Enter a vuoto: i "monoliti" (lista curata, nessuna chiamata IA)
  function showMonoliti(histMode = "push") {
    reqIdRef.current++;
    const albums = pickMonoliti();
    commitView({
      promptText: MONOLITI_PROMPT_BASE,
      label: "Monoliti",
      albums,
      subs: albums.map((a) => a.genre),
      url: `${window.location.pathname}?r=monoliti`,
      histMode,
      extra: { monoliti: true },
    });
    setError("");
  }

  function submitFree() {
    const q = query.trim();
    if (q) runSearch(q, { label: q });
    else showMonoliti();
  }

  // --- Inserimento vocale (Web Speech API) ---
  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    setVoiceSupported(true);
    const rec = new SR();
    rec.lang = "it-IT";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      let txt = "";
      for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
      setQuery(txt);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    return () => {
      try {
        rec.abort();
      } catch {
        /* noop */
      }
    };
  }, []);

  function toggleVoice() {
    const rec = recognitionRef.current;
    if (!rec) return;
    if (listening) {
      rec.stop();
      setListening(false);
      return;
    }
    try {
      setQuery("");
      rec.start();
      setListening(true);
    } catch {
      /* start() lanciato mentre già attivo: ignora */
    }
  }

  // Scorri automaticamente ai risultati (sottofiltri in cima) dopo una
  // ricerca/monoliti avviati dall'utente — non sul tasto indietro.
  useEffect(() => {
    if (!scrollPendingRef.current) return;
    scrollPendingRef.current = false;
    const el = scrollAnchorRef.current;
    if (!el) return;
    // doppio rAF: aspetta che il nuovo layout (sottofiltri + risultati) sia
    // completo prima di calcolare la posizione di scroll
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        el.scrollIntoView({ behavior: "smooth", block: "start" })
      )
    );
  }, [viewNonce]);

  // Avvio: ripristina da history.state, oppure ?mood= / ?r=
  useEffect(() => {
    const saved = window.history.state?.ftSearch;
    if (saved?.albums?.length) {
      applyState(saved);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const moodParam = params.get("mood");
    const rParam = params.get("r");
    if (moodParam) {
      runSearch(moodParam, { label: "", history: "replace" });
    } else if (rParam === "monoliti") {
      showMonoliti("replace");
    } else if (rParam) {
      runSearch(rParam.replace(/-/g, " "), { label: "", history: "replace" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tasto indietro/avanti del browser
  useEffect(() => {
    function onPop(e) {
      const ft = e.state?.ftSearch;
      if (ft?.albums?.length) applyState(ft);
      else clearToStart();
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyState, clearToStart]);

  function refine(sub) {
    const base = promptRef.current || activeLabel || "";
    const exclude = (results || []).map((a) => `${a.artist} – ${a.title}`).join("; ");
    const prompt =
      `${base}\n\nOra restringi e varia la selezione in questa direzione: "${sub}". ` +
      `Resta coerente con il punto di partenza. Proponi 3 album DIVERSI da questi già mostrati: ${exclude}.`;
    runSearch(prompt, { label: sub });
  }

  function findSimilar(album) {
    runSearch(
      `Album simili a "${album.title}" di ${album.artist}, stesso genere/atmosfera ma dischi diversi.`,
      { label: `Simili a ${album.title}` }
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-6 pb-16 pt-6 sm:pt-10">
      {/* CAMPO LIBERO — elemento principale */}
      <div className="w-full max-w-2xl mx-auto">
        {!searchActive && (
          <h1 className="text-center text-2xl sm:text-3xl font-extrabold tracking-tight mb-5">
            Cosa ti va di ascoltare?
          </h1>
        )}

        <div className="relative">
          <i className="fa-solid fa-magnifying-glass absolute left-6 top-1/2 -translate-y-1/2 text-zinc-400 z-10"></i>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitFree()}
            placeholder="Racconta cosa vuoi ascoltare, o come ti senti…"
            className={`glass w-full rounded-full py-5 pl-14 ${
              voiceSupported ? "pr-24" : "pr-16"
            } placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 transition shadow-lg text-lg`}
          />

          {voiceSupported && (
            <button
              onClick={toggleVoice}
              aria-label={listening ? "Interrompi dettatura" : "Dettatura vocale"}
              className={`absolute right-[3.25rem] top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center transition ${
                listening ? "text-accent bg-accent/10" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <i className={`fa-solid ${listening ? "fa-microphone-lines fa-fade" : "fa-microphone"}`}></i>
            </button>
          )}

          <button
            onClick={submitFree}
            disabled={loading}
            aria-label="Cerca"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-accent hover:bg-accent-hover text-ink w-9 h-9 rounded-full flex items-center justify-center transition disabled:opacity-50"
          >
            <i className="fa-solid fa-arrow-right text-sm"></i>
          </button>
        </div>
      </div>

      {/* ATMOSFERE — posizione secondaria; su mobile spariscono nei risultati */}
      <div className={searchActive ? "hidden sm:block" : "block"}>
        <p className="text-center text-sm text-zinc-500 mt-10 mb-6">
          …o parti da qui: cerchi un'atmosfera?
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 max-w-5xl mx-auto">
          {ATMOSPHERES.map((a) => (
            <button
              key={a.label}
              onClick={() => runSearch(a.prompt, { label: a.label })}
              disabled={loading}
              className="glass rounded-2xl p-6 flex flex-col items-center justify-center gap-3 hover:-translate-y-1 transition disabled:opacity-50 disabled:hover:translate-y-0"
            >
              <span className="text-4xl">{a.emoji}</span>
              <span className="font-semibold text-lg">{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Ancora per lo scroll automatico ai risultati */}
      <div ref={scrollAnchorRef} className="scroll-mt-4"></div>

      {/* SOTTOFILTRI */}
      {(hasResults || loading) && subfilters.length > 0 && (
        <div key={`sf-${viewNonce}`} className="ft-rise mt-10 sm:mt-12">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest mb-3 flex items-center gap-2">
            <i className="fa-solid fa-sliders text-accent"></i>
            Affina la ricerca
            {activeLabel && (
              <>
                <span className="text-zinc-600">·</span>
                <span className="normal-case tracking-normal font-medium text-zinc-300 truncate max-w-[16rem]">
                  {activeLabel}
                </span>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {subfilters.map((s) => (
              <button
                key={s}
                onClick={() => refine(s)}
                disabled={loading}
                className="glass rounded-full px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 hover:border-accent/40 hover:text-accent disabled:opacity-50 disabled:hover:translate-y-0"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && !hasResults && (
        <div className="mt-14 text-center text-zinc-400 text-sm">
          <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Verifica album in corso...
        </div>
      )}

      {error && <p className="mt-10 text-center text-sm text-red-400">{error}</p>}

      {hasResults && (
        <div
          key={`res-${viewNonce}`}
          className={`ft-rise mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 items-start transition-opacity duration-200 ${
            loading ? "opacity-40 pointer-events-none" : "opacity-100"
          }`}
        >
          {results.map((album) => {
            const key = `${album.artist}-${album.title}`;
            return (
              <AlbumCard
                key={key}
                album={album}
                expanded={expandedKey === key}
                onToggle={() => setExpandedKey((k) => (k === key ? null : key))}
                onFindSimilar={findSimilar}
              />
            );
          })}
        </div>
      )}

      {loading && hasResults && (
        <div className="mt-6 text-center text-zinc-500 text-xs">
          <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Aggiorno i risultati...
        </div>
      )}
    </div>
  );
}
