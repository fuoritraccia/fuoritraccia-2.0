import { useState, useEffect, useRef, useCallback } from "react";
import AlbumCard from "./AlbumCard";
import { pickSessionMoods } from "../../data/moods";
import { pickMonoliti } from "../../data/monoliti";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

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
  const [moods, setMoods] = useState([]); // popolati lato client per non rompere l'hydration

  const promptRef = useRef("");
  const reqIdRef = useRef(0);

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

  function onTextareaKey(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitFree();
    }
  }

  // Mood a rotazione (solo lato client)
  useEffect(() => {
    setMoods(pickSessionMoods(6));
  }, []);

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
          <div className="text-center mb-5 ft-rise">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Cosa ti va di ascoltare?
            </h1>
            <p className="text-sm text-zinc-400 mt-2">
              Una frase, un'immagine, uno stato d'animo. Al resto pensa l'IA.
            </p>
          </div>
        )}

        <div className="relative">
          <textarea
            rows={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onTextareaKey}
            placeholder="Racconta cosa vuoi ascoltare, o come ti senti…"
            className="glass w-full rounded-2xl py-4 pl-5 pr-14 resize-none placeholder-zinc-500 focus:outline-none focus:border-accent focus:bg-white/10 transition shadow-lg text-base sm:text-lg leading-relaxed"
          />
          <button
            onClick={submitFree}
            disabled={loading}
            aria-label="Cerca"
            className="absolute right-3 bottom-3 bg-accent hover:bg-accent-hover text-ink w-9 h-9 rounded-xl flex items-center justify-center transition disabled:opacity-50"
          >
            <i className="fa-solid fa-arrow-up text-sm"></i>
          </button>
        </div>

        {!searchActive && (
          <p className="text-center text-xs text-zinc-600 mt-2.5">
            Premi invio a vuoto per i dischi che tutti dovrebbero conoscere
          </p>
        )}
      </div>

      {/* MOOD — posizione secondaria, si nascondono su mobile nella vista risultati */}
      {moods.length > 0 && (
        <div className={`ft-rise mt-10 sm:mt-12 ${searchActive ? "hidden sm:block" : "block"}`}>
          <p className="text-center text-[11px] font-semibold text-zinc-600 uppercase tracking-widest mb-4">
            …o parti da qui
          </p>
          <div className="flex flex-wrap justify-center gap-2 max-w-3xl mx-auto">
            {moods.map((m) => (
              <button
                key={m}
                onClick={() => runSearch(m, { label: m })}
                disabled={loading}
                className="glass rounded-full px-4 py-2 text-sm text-zinc-300 transition hover:-translate-y-0.5 hover:border-accent/40 hover:text-accent disabled:opacity-50 disabled:hover:translate-y-0"
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      )}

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
