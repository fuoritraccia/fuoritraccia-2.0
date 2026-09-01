import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import AlbumCard from "./AlbumCard";
import SearchSkeleton from "./SearchSkeleton";
import { pickMonoliti } from "../../data/genres";
import { getContext, pickFeatured } from "../../data/featured";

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
{"albums":[{"artist":"...","title":"...","genre":"...","year":"....","description":"una frase evocativa"}],"subfilters":[{"label":"...","kind":"genre"}]}
- "albums": esattamente 3 album reali e verificabili, mai singoli, mai brani sciolti.
- "subfilters": 4-6 leve per cambiare i PROSSIMI 3 risultati rispetto a quelli qui sopra. Ogni voce è un oggetto {"label":"...","kind":"..."}:
  * kind "genre" = un sotto-genere o una scena più circoscritta (es. "post-bop", "shoegaze britannico")
  * kind "era"   = un'epoca precisa (es. "anni '70", "primi 2000")
  * kind "axis"  = uno spostamento lungo una dimensione (es. "più ruvido", "più strumentale", "meno conosciuti", "più recenti")
  Includi 2-3 voci genre/era e 1-2 voci axis. Etichette brevi (1-3 parole), minuscole, diverse tra loro,
  niente aggettivi generici, niente nomi di artisti o album, niente cose già vere di tutti e 3 gli album qui sopra.`;

const MONOLITI_PROMPT_BASE =
  "i dischi più imprescindibili e fondamentali, i pilastri di ogni grande genere musicale";

const KINDS = new Set(["genre", "era", "axis"]);

/** Normalizza i sottofiltri (stringhe vecchie o oggetti nuovi) in { label, kind }. */
function normalizeSubfilters(arr, { query = "", activeLabel = "", prev = [] } = {}) {
  if (!Array.isArray(arr)) return [];
  const stop = new Set(
    [query, activeLabel, ...prev.map((p) => (typeof p === "string" ? p : p.label))]
      .join(" ")
      .toLowerCase()
      .split(/[^a-zà-ù0-9']+/i)
      .filter(Boolean)
  );
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const obj = typeof raw === "string" ? { label: raw, kind: "genre" } : raw || {};
    let label = String(obj.label || "").trim().replace(/^["'•\-\s]+/, "").replace(/["'\s]+$/, "");
    if (!label || label.length > 36) continue;
    const kind = KINDS.has(obj.kind) ? obj.kind : "genre";
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    // scarta se coincide esattamente col contesto già attivo o con la query
    if (key === activeLabel.toLowerCase() || key === query.toLowerCase()) continue;
    // scarta se è una parola singola già presente nella query/contesto
    if (!label.includes(" ") && stop.has(key)) continue;
    seen.add(key);
    out.push({ label, kind });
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
  const [ctx, setCtx] = useState(null); // contesto ora/giorno/stagione, solo dopo il mount
  const [featSalt, setFeatSalt] = useState(0);
  const [vetrinaOpen, setVetrinaOpen] = useState(false); // isola: chiusa su mobile, sempre aperta su lg (CSS)

  const baseIntentRef = useRef(""); // intento originale dell'utente (non cresce col drill-down)
  const reqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const scrollPendingRef = useRef(false);

  const hasResults = Array.isArray(results) && results.length > 0;
  const searchActive = hasResults || loading || error;

  const applyState = useCallback((ft) => {
    reqIdRef.current++;
    baseIntentRef.current = ft.intent || ft.promptText || "";
    setLoading(false);
    setError("");
    setResults(ft.albums && ft.albums.length ? ft.albums : null);
    setSubfilters(normalizeSubfilters(ft.subfilters));
    setActiveLabel(ft.label || "");
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  const clearToStart = useCallback(() => {
    reqIdRef.current++;
    baseIntentRef.current = "";
    setLoading(false);
    setError("");
    setResults(null);
    setSubfilters([]);
    setActiveLabel("");
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  function commitView({ promptText, label, albums, subs, url, histMode, intent, extra = {} }) {
    if (intent != null) baseIntentRef.current = intent;
    setResults(albums);
    setSubfilters(subs);
    setActiveLabel(label);
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
    setLoading(false);
    if (histMode !== "replace") scrollPendingRef.current = true;
    const entry = {
      ftSearch: { promptText, label, albums, subfilters: subs, intent: baseIntentRef.current, ...extra },
    };
    if (histMode === "replace") window.history.replaceState(entry, "", url);
    else window.history.pushState(entry, "", url);
  }

  async function runSearch(promptText, { label = "", history: histMode = "push", intent } = {}) {
    if (!promptText || !promptText.trim()) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    setExpandedKey(null);
    if (histMode === "push") {
      // porta subito l'utente sullo skeleton, senza aspettare la risposta
      scrollPendingRef.current = true;
      setViewNonce((n) => n + 1);
    }

    const prompt = `Un utente cerca musica descrivendo così il suo mood/richiesta: "${promptText}".\n${RESPONSE_SCHEMA_HINT}`;

    const ctrl = new AbortController();
    const killer = setTimeout(() => ctrl.abort(), 28000);
    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: GEMINI_MODEL,
          payload: {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          },
        }),
      });
      clearTimeout(killer);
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
        subs: normalizeSubfilters(parsed.subfilters, {
          query: intent ?? baseIntentRef.current,
          activeLabel: label || "",
          prev: subfilters,
        }),
        url: `${window.location.pathname}?r=${slugify(label || promptText)}`,
        histMode,
        intent,
      });
    } catch (e) {
      clearTimeout(killer);
      if (reqId !== reqIdRef.current) return;
      setError(
        e?.name === "AbortError"
          ? "La ricerca ci sta mettendo troppo. Riprova tra un momento."
          : "Qualcosa è andato storto nella ricerca. Riprova tra poco."
      );
      setLoading(false);
    }
  }

  // Enter a vuoto: i "monoliti" (lista curata, nessuna chiamata)
  function showMonoliti(histMode = "push") {
    reqIdRef.current++;
    const albums = pickMonoliti();
    commitView({
      promptText: MONOLITI_PROMPT_BASE,
      label: "Monoliti",
      albums,
      subs: normalizeSubfilters(albums.map((a) => ({ label: a.genre, kind: "genre" }))),
      url: `${window.location.pathname}?r=monoliti`,
      histMode,
      intent: MONOLITI_PROMPT_BASE,
      extra: { monoliti: true },
    });
    setError("");
  }

  function submitFree() {
    const q = query.trim();
    if (q) runSearch(q, { label: q, intent: q });
    else showMonoliti();
  }

  // Contesto (ora/giorno/stagione) calcolato solo lato client
  useEffect(() => {
    setCtx(getContext());
  }, []);

  const featured = useMemo(
    () => (ctx ? pickFeatured(ctx, 3, featSalt) : []),
    [ctx, featSalt]
  );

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

  // Scroll automatico ai risultati (sottofiltri in cima) — non sul tasto indietro
  useEffect(() => {
    if (!scrollPendingRef.current) return;
    scrollPendingRef.current = false;
    const el = scrollAnchorRef.current;
    if (!el) return;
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
      runSearch(moodParam, { label: "", history: "replace", intent: moodParam });
    } else if (rParam === "monoliti") {
      showMonoliti("replace");
    } else if (rParam) {
      const t = rParam.replace(/-/g, " ");
      runSearch(t, { label: "", history: "replace", intent: t });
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

  function refine(subLabel) {
    const intent = baseIntentRef.current || "";
    const focus =
      activeLabel && activeLabel !== "Monoliti" ? ` (al momento sto guardando "${activeLabel}")` : "";
    const exclude = (results || []).map((a) => `"${a.title}"`).join(", ");
    const prompt =
      `${intent}${focus}. Ora sposta la selezione verso: "${subLabel}", ` +
      `restando coerente con la richiesta iniziale. Proponi 3 album diversi da: ${exclude}.`;
    runSearch(prompt, { label: subLabel });
  }

  function findSimilar(album) {
    const phrase = `Album simili a "${album.title}" di ${album.artist}, stesso genere/atmosfera ma dischi diversi.`;
    runSearch(phrase, { label: `Simili a ${album.title}`, intent: phrase });
  }

  const btn = "tap transition"; // feedback al tocco immediato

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
              className={`${btn} absolute right-[3.25rem] top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center ${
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
            className={`${btn} absolute right-2.5 top-1/2 -translate-y-1/2 bg-accent hover:bg-accent-hover text-ink w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-50`}
          >
            <i className="fa-solid fa-arrow-right text-sm"></i>
          </button>
        </div>
      </div>

      {/* VETRINA CONTESTUALE — solo home, prima di una ricerca.
          Su mobile è un'isola che si apre al tap; su desktop è sempre aperta. */}
      {!searchActive && ctx && featured.length > 0 && (
        <div className="ft-rise mt-12 max-w-5xl mx-auto">
          {/* Testata isola — solo mobile */}
          <button
            onClick={() => setVetrinaOpen((o) => !o)}
            aria-expanded={vetrinaOpen}
            className="lg:hidden tap w-full glass rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-left"
          >
            <span className="text-sm min-w-0 truncate">
              <span className="text-zinc-300 font-medium">{ctx.label}</span>
              <span className="text-zinc-600"> · </span>
              <span className="text-zinc-500">{featured.length} dischi per adesso</span>
            </span>
            <i
              className={`fa-solid fa-chevron-down text-xs shrink-0 transition-transform duration-300 ${
                vetrinaOpen ? "rotate-180 text-accent" : "text-zinc-500"
              }`}
            ></i>
          </button>

          <div className={`vetrina-panel ${vetrinaOpen ? "is-open" : ""}`}>
            <div>
              <div className="pt-4 lg:pt-0">
                {/* Riga contestuale — desktop */}
                <div className="hidden lg:flex items-baseline justify-between gap-3 mb-4">
                  <p className="text-sm text-zinc-500">
                    <span className="text-zinc-300">{ctx.label}</span>
                    <span className="text-zinc-600"> · </span>
                    {ctx.hint}
                  </p>
                  <button
                    onClick={() => setFeatSalt((s) => s + 1)}
                    aria-label="Rimescola i consigli"
                    className="tap text-zinc-500 hover:text-accent text-xs flex items-center gap-1.5 shrink-0"
                  >
                    <i className="fa-solid fa-shuffle"></i> rimescola
                  </button>
                </div>
                {/* Rimescola — mobile, dentro il pannello */}
                <div className="lg:hidden flex justify-end mb-3">
                  <button
                    onClick={() => setFeatSalt((s) => s + 1)}
                    aria-label="Rimescola i consigli"
                    className="tap text-zinc-500 hover:text-accent text-xs flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-shuffle"></i> rimescola
                  </button>
                </div>

                <div
                  key={`feat-${featSalt}`}
                  className="ft-rise grid gap-4 sm:grid-cols-2 lg:grid-cols-3 items-start"
                >
                  {featured.map((a) => {
                    const k = `${a.artist}-${a.title}`;
                    return (
                      <AlbumCard
                        key={k}
                        album={{ ...a, description: a.blurb }}
                        compact
                        expanded={expandedKey === k}
                        onToggle={() => setExpandedKey((x) => (x === k ? null : k))}
                        onFindSimilar={findSimilar}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ATMOSFERE — posizione secondaria; su mobile spariscono nei risultati */}
      <div className={searchActive ? "hidden sm:block" : "block"}>
        <p className="text-center text-sm text-zinc-500 mt-12 mb-6">
          …o parti da qui: cerchi un'atmosfera?
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 max-w-5xl mx-auto">
          {ATMOSPHERES.map((a) => (
            <button
              key={a.label}
              onClick={() => runSearch(a.prompt, { label: a.label, intent: a.prompt })}
              disabled={loading}
              className="tap glass glass-lift rounded-2xl p-6 flex flex-col items-center justify-center gap-3 transition disabled:opacity-50"
            >
              <span className="text-4xl">{a.emoji}</span>
              <span className="font-semibold text-lg">{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Ancora per lo scroll automatico ai risultati */}
      <div ref={scrollAnchorRef} className="scroll-mt-4"></div>

      {/* SOTTOFILTRI (senza etichetta) */}
      {(hasResults || loading) && subfilters.length > 0 && (
        <div key={`sf-${viewNonce}`} className="ft-rise mt-10 sm:mt-12 flex flex-wrap gap-2">
          {subfilters.map((s) => (
            <button
              key={s.label}
              onClick={() => refine(s.label)}
              disabled={loading}
              className="tap glass rounded-full px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 hover:border-accent/40 hover:text-accent disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {s.kind === "axis" && (
                <i className="fa-solid fa-arrows-up-down text-[10px] text-accent/70"></i>
              )}
              {s.label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-10 text-center text-sm text-red-400">{error}</p>}

      {/* Skeleton durante il caricamento */}
      {loading && (
        <SearchSkeleton count={hasResults ? results.length : 3} />
      )}

      {/* Risultati */}
      {!loading && hasResults && (
        <div
          key={`res-${viewNonce}`}
          className="ft-rise mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 items-start"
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
    </div>
  );
}
