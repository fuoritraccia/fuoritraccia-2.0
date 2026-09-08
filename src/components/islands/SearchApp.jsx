import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import SearchSkeleton from "./SearchSkeleton";
import MediaCard from "./MediaCard";
import CardRow from "./CardRow";
import GenreTile, { toneForIndex } from "./GenreTile";
import { pickMonoliti, GENRES } from "../../data/genres";
import { getContext, pickFeatured } from "../../data/featured";
import { getLibrary } from "../../lib/library";
import { ATMOSPHERES, getAtmosphere, pickAtmospherePrompt } from "../../data/atmospheres";
import { useAuth } from "../../hooks/useAuth";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

// --- Riconoscimento d'intento (client, deterministico) ---
// Formule di somiglianza: se presenti, il riferimento X NON va mostrato.
const SIMILARITY_RE =
  /\b(?:qualcosa\s+(?:di\s+)?simile\s+a|(?:qualcosa|album|un\s+album|dischi|un\s+disco|roba|pezzi|cose)\s+(?:come|tipo)|simil[ei]\s+a|assomigli\w*\s+a|sull[oe']?\s*stile\s+di|nell[oe']?\s*stile\s+di|sulla\s+falsariga\s+di|alla\s+maniera\s+di|che\s+ricord[ai]\b|nel\s+mood\s+di|stess[ao]\s+(?:atmosfera|vibe|mood)\s+(?:di|come)|sul\s+genere\s+di|vibe\s+di|nell[oe']?\s*spirito\s+di)\s+(.+)/i;

function detectSimilarity(q) {
  const m = String(q || "").match(SIMILARITY_RE);
  if (!m) return null;
  const ref = m[1]
    .trim()
    .replace(/^["'«“”]+/, "")
    .replace(/["'»“”]+\s*$/, "")
    .replace(/[.?!,;:]+$/, "")
    .trim();
  return ref ? { reference: ref } : null;
}

// Vocabolario tipico di una frase-mood breve (non un titolo).
const MOOD_WORDS_RE =
  /\b(musica|canzon[ei]|brani|sound|vibe|atmosfer[ae]|mood|energ[ia]|energic[oa]|ritmo|ritmat[ao]|genere|stile|rilassant[ei]|allegr[oa]e?|trist[ei]|malinconic[oa]|cup[ao]|ballabile|strumental[ei]|acustic[oa]|elettronic[ao]|studiare|studio|pioggia|sera|mattina|estate|inverno|viaggio|corsa|palestra|fest[ae]|party)\b/i;

// Euristica "sembra il titolo di un album" (decide se interpellare album-lookup)
function looksLikeTitle(q) {
  const t = String(q || "").trim();
  if (/["'«»“”]/.test(t)) return true;
  if (/\b(album|disco|dischi|lp|ep)\b/i.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > 5) return false;
  if (MOOD_WORDS_RE.test(t)) return false;
  return true;
}

function normStr(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*[([][^)\]]*[)\]]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Un risultato coincide col riferimento da escludere / da fissare? */
function sameAlbum(album, ref) {
  if (!album || !ref) return false;
  const at = normStr(album.title);
  if (!at) return false;
  if (typeof ref === "string") {
    const rt = normStr(ref);
    return !!rt && (at === rt || (rt.length > 3 && (at.includes(rt) || rt.includes(at))));
  }
  const rt = normStr(ref.title);
  const titleMatch = !!rt && (at === rt || (at.length > 3 && (at.includes(rt) || rt.includes(at))));
  if (!titleMatch) return false;
  if (ref.artist && album.artist) {
    const aa = normStr(album.artist);
    const ra = normStr(ref.artist);
    return aa === ra || aa.includes(ra) || ra.includes(aa);
  }
  return true;
}

const RESPONSE_SCHEMA_HINT = `Rispondi ESCLUSIVAMENTE con un JSON valido nel formato:
{"albums":[{"artist":"...","title":"...","genre":"...","year":"....","description":"una frase evocativa"}],"subfilters":[{"label":"...","kind":"genre"}]}
- "albums": esattamente 3 album reali e verificabili, mai singoli, mai brani sciolti.
- "subfilters": 5-8 leve per cambiare i PROSSIMI 3 risultati rispetto a quelli qui sopra. Ogni voce è un oggetto {"label":"...","kind":"..."}:
  * kind "genre" = un sotto-genere o una scena più circoscritta (es. "post-bop", "shoegaze britannico")
  * kind "era"   = un'epoca precisa (es. "anni '70", "primi 2000")
  * kind "axis"  = uno spostamento lungo una dimensione (es. "più ruvido", "più strumentale", "meno conosciuti", "più recenti")
  Includi 3-5 voci genre/era e 2-3 voci axis. Etichette brevi (1-3 parole), minuscole, diverse tra loro,
  niente aggettivi generici, niente nomi di artisti o album, niente cose già vere di tutti e 3 gli album qui sopra.
  Dammi solo leve davvero pertinenti: meglio 5 calzanti che 8 forzate.`;

const MONOLITI_PROMPT_BASE =
  "i dischi più imprescindibili e fondamentali, i pilastri di ogni grande genere musicale";

// Modalità "dai tuoi salvati": mood neutro quando l'utente non sceglie un'atmosfera
// (entra da "Scegli per me"). Funziona bene sia in modalità web che favorites.
const FAV_ANY_PROMPT =
  "qualcosa di bello da ascoltare adesso, con un po' di varietà rispetto alle scelte più ovvie";

/** Riga di vincoli cumulativi (sottofiltri attivati + "+ altro") per il prompt. */
function filterClause(filters) {
  if (!filters || !filters.length) return "";
  return ` Rispetta INSIEME, tutti contemporaneamente, questi vincoli: ${filters
    .map((f) => `"${f}"`)
    .join(", ")}.`;
}

/** Prompt per far scegliere a Gemini 3 dischi SOLO tra i preferiti salvati. */
function favoritesPrompt(moodText, library, filters = []) {
  const list = library
    .slice(0, 120)
    .map(
      (a) =>
        `- ${a.artist} — ${a.title}${a.genre ? ` (${a.genre})` : ""}${a.year ? `, ${a.year}` : ""}`
    )
    .join("\n");
  return (
    `Questi sono gli album che l'utente ha salvato nei preferiti:\n${list}\n\n` +
    `L'utente ora cerca: "${moodText}".${filterClause(filters)}\n` +
    `Scegli ESATTAMENTE 3 album da QUESTA LISTA (solo da questa, non aggiungerne altri) ` +
    `che rispondono meglio a quella richiesta. Se meno di 3 sono adatti, restituisci solo quelli.\n` +
    RESPONSE_SCHEMA_HINT
  );
}

const KINDS = new Set(["genre", "era", "axis"]);

/**
 * Normalizza i sottofiltri PROPOSTI da Gemini (stringhe vecchie o oggetti nuovi)
 * in { label, kind }. `exclude` = vincoli già attivi, che non vanno riproposti
 * (compaiono già come chip attivi).
 */
function normalizeSubfilters(arr, { query = "", activeLabel = "", prev = [], exclude = [] } = {}) {
  if (!Array.isArray(arr)) return [];
  const stop = new Set(
    [query, activeLabel, ...prev.map((p) => (typeof p === "string" ? p : p.label))]
      .join(" ")
      .toLowerCase()
      .split(/[^a-zà-ù0-9']+/i)
      .filter(Boolean)
  );
  const excludeSet = new Set(exclude.map((s) => String(s).toLowerCase()));
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const obj = typeof raw === "string" ? { label: raw, kind: "genre" } : raw || {};
    let label = String(obj.label || "").trim().replace(/^["'•\-\s]+/, "").replace(/["'\s]+$/, "");
    if (!label || label.length > 36) continue;
    const kind = KINDS.has(obj.kind) ? obj.kind : "genre";
    const key = label.toLowerCase();
    if (seen.has(key) || excludeSet.has(key)) continue;
    if (key === activeLabel.toLowerCase() || key === query.toLowerCase()) continue;
    if (!label.includes(" ") && stop.has(key)) continue;
    seen.add(key);
    out.push({ label, kind });
    if (out.length >= 8) break;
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

const GREETING = {
  notte: "Ancora sveglio",
  mattina: "Buongiorno",
  pomeriggio: "Buon pomeriggio",
  sera: "Buonasera",
};

// Ogni tanto al posto del saluto orario esce "Bentornato": la Home non dice
// sempre la stessa cosa. Scelto una volta al mount, mai in fase di render
// (altrimenti cambierebbe a ogni aggiornamento di stato).
const BACK_GREETING_ODDS = 0.3;

// Prima visita: il messaggio di benvenuto compare una volta sola, per
// dispositivo. Segnato solo quando la Home a riposo è davvero a schermo.
const HOME_SEEN_KEY = "fuoritraccia_home_seen";

// "Consigliati per te": la selezione resta fissa per tutta la giornata (in
// localStorage, per data). Cambia da sola al giorno dopo; "Rimescola" ne forza
// una nuova subito e la fissa come selezione del giorno.
const HOME_FEAT_KEY = "fuoritraccia_home_featured";
const todayStr = () => new Date().toISOString().slice(0, 10);

function loadDailyFeatured() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(HOME_FEAT_KEY) || "null");
    if (raw && raw.date === todayStr() && Array.isArray(raw.albums) && raw.albums.length) {
      return raw.albums;
    }
  } catch {
    /* noop */
  }
  return null;
}
function saveDailyFeatured(albums) {
  try {
    window.localStorage.setItem(HOME_FEAT_KEY, JSON.stringify({ date: todayStr(), albums }));
  } catch {
    /* noop */
  }
}

// Riga di chip a scorrimento orizzontale — stesso pattern di CardRow (fade sul
// bordo destro per far capire che continua). Usata sia per i sottofiltri IA
// (modalità web) sia per le atmosfere (modalità "dai tuoi salvati").
function ChipRow({ children }) {
  return (
    <div className="ft-rise row-fade -mx-5 sm:-mx-6 lg:-mx-10 mt-4">
      <div className="row-scroll px-5 sm:px-6 lg:px-10 pb-1" style={{ gap: 8 }}>
        {children}
      </div>
    </div>
  );
}

function Chip({ selected, deselectable, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`tap shrink-0 rounded-pill px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition disabled:opacity-50 ${
        selected
          ? "bg-accent text-accent-ink"
          : "bg-paper-sunk text-ink border border-ink/10 hover:border-ink/25"
      }`}
    >
      {children}
      {selected && deselectable && (
        <span aria-hidden="true" className="ml-1.5 opacity-70">×</span>
      )}
    </button>
  );
}

// "+ altro": diventa un input a pillola in-place. 16px reali (niente zoom iOS)
// ridotti otticamente a ~13px via .ft-chip-input (vedi global.css).
function ChipInput({ onCommit, onCancel }) {
  const [v, setV] = useState("");
  const doneRef = useRef(false);
  const commit = (val) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(val);
  };
  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };
  return (
    <span className="ft-chip-input-wrap shrink-0">
      <input
        autoFocus
        className="ft-chip-input"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(v);
          else if (e.key === "Escape") cancel();
        }}
        onBlur={() => (v.trim() ? commit(v) : cancel())}
        placeholder="un vincolo tuo…"
        aria-label="Aggiungi un vincolo alla ricerca"
      />
    </span>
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
  const [source, setSource] = useState("web"); // "web" (nuove scoperte) | "favorites" (tra i salvati)
  const [activeAtmo, setActiveAtmo] = useState(""); // chiave atmosfera corrente, per la pill attiva
  const [activeFilters, setActiveFilters] = useState([]); // vincoli cumulativi (sottofiltri toggle + "+ altro")
  const [constraintEditing, setConstraintEditing] = useState(false); // "+ altro" in modifica
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [ctx, setCtx] = useState(null); // contesto ora/giorno/stagione, solo dopo il mount
  const [featured, setFeatured] = useState([]); // "Consigliati per te" — stabile per 24h
  const [weather, setWeather] = useState(null); // { tag, condition, temp, isDay } — solo se disponibile
  const [geoState, setGeoState] = useState("unknown"); // unknown | prompt | granted | denied | unsupported
  const [recent, setRecent] = useState([]); // ultimi salvati (localStorage), per la riga della Home
  const [firstVisit, setFirstVisit] = useState(false); // mai vista la Home su questo dispositivo
  const [useBackGreeting, setUseBackGreeting] = useState(false); // "Bentornato" invece del saluto orario

  const { user } = useAuth();
  const firstName = (
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    ""
  )
    .trim()
    .split(/\s+/)[0]; // solo un nome vero: mai la parte prima della @ dell'email

  const baseIntentRef = useRef(""); // intento originale dell'utente (non cresce col drill-down)
  const lastSearchRef = useRef(null); // { promptText, label, intent, atmoKey } — per rieseguire cambiando sorgente
  const reqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const scrollPendingRef = useRef(false);

  const hasResults = Array.isArray(results) && results.length > 0;
  const searchActive = hasResults || loading || error;

  const applyState = useCallback((ft) => {
    reqIdRef.current++;
    baseIntentRef.current = ft.intent || ft.promptText || "";
    const filters = Array.isArray(ft.activeFilters) ? ft.activeFilters : [];
    setLoading(false);
    setError("");
    setResults(ft.albums && ft.albums.length ? ft.albums : null);
    setSubfilters(normalizeSubfilters(ft.subfilters, { exclude: filters }));
    setActiveLabel(ft.label || "");
    setSource(ft.source === "favorites" ? "favorites" : "web");
    setActiveAtmo(ft.atmoKey || "");
    setActiveFilters(filters);
    setConstraintEditing(false);
    if (ft.promptText) {
      lastSearchRef.current = {
        promptText: ft.promptText,
        label: ft.label || "",
        intent: baseIntentRef.current,
        atmoKey: ft.atmoKey || "",
      };
    }
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  const clearToStart = useCallback(() => {
    reqIdRef.current++;
    baseIntentRef.current = "";
    lastSearchRef.current = null;
    setLoading(false);
    setError("");
    setResults(null);
    setSubfilters([]);
    setActiveLabel("");
    setSource("web");
    setActiveAtmo("");
    setActiveFilters([]);
    setConstraintEditing(false);
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  function commitView({ promptText, label, albums, subs, url, histMode, intent, extra = {} }) {
    if (intent != null) baseIntentRef.current = intent;
    setResults(albums);
    setSubfilters(subs);
    setActiveLabel(label);
    setExpandedKey(null);
    setConstraintEditing(false);
    setViewNonce((n) => n + 1);
    setLoading(false);
    if (histMode !== "replace") scrollPendingRef.current = true;
    const entry = {
      ftSearch: { promptText, label, albums, subfilters: subs, intent: baseIntentRef.current, ...extra },
    };
    if (histMode === "replace") window.history.replaceState(entry, "", url);
    else window.history.pushState(entry, "", url);
  }

  async function runSearch(
    promptText,
    {
      label = "",
      history: histMode = "push",
      intent,
      pin = null,
      exclude = null,
      source: src = "web",
      atmoKey = "",
      filtersActive = [],
      avoid = [],
    } = {}
  ) {
    if (!promptText || !promptText.trim()) return;
    const fromFavorites = src === "favorites";
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    setExpandedKey(null);
    setSource(src);
    setActiveAtmo(atmoKey);
    setActiveFilters(filtersActive);
    setConstraintEditing(false);
    lastSearchRef.current = { promptText, label, intent: intent ?? baseIntentRef.current, atmoKey };
    if (histMode === "push") {
      scrollPendingRef.current = true;
      setViewNonce((n) => n + 1);
    }

    // URL: le atmosfere e la modalità "salvati" restano nella query per il reload.
    const qs = new URLSearchParams();
    if (atmoKey) qs.set("atmo", atmoKey);
    if (fromFavorites) qs.set("source", "favorites");
    if (!atmoKey) qs.set("r", slugify(label || promptText));
    const url = `${window.location.pathname}?${qs.toString()}`;

    let library = null;
    if (fromFavorites) {
      library = getLibrary();
      if (library.length === 0) {
        if (intent != null) baseIntentRef.current = intent;
        setResults(null);
        setSubfilters([]);
        setActiveLabel(label || "");
        setLoading(false);
        setError("__no_favorites__");
        return;
      }
    }

    const avoidLine = avoid.length
      ? ` Evita di riproporre: ${avoid.map((t) => `"${t}"`).join(", ")}.`
      : "";
    const prompt = fromFavorites
      ? favoritesPrompt(promptText, library, filtersActive)
      : `Un utente cerca musica descrivendo così il suo mood/richiesta: "${promptText}".` +
        `${filterClause(filtersActive)}${avoidLine}\n${RESPONSE_SCHEMA_HINT}`;

    const ctrl = new AbortController();
    const killer = setTimeout(() => ctrl.abort(), 28000);
    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: GEMINI_MODEL,
          verifyAlbums: !fromFavorites, // i salvati sono già album reali: niente verifica Discogs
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
      const suggested = Array.isArray(parsed.albums) ? parsed.albums : [];

      let albums;
      if (fromFavorites) {
        // Enforcement: tieni SOLO i dischi che sono davvero nella libreria.
        albums = [];
        for (const g of suggested) {
          const hit = library.find((l) => sameAlbum(l, { artist: g.artist, title: g.title }));
          if (hit && !albums.some((x) => x.id === hit.id)) {
            albums.push({ ...hit, description: g.description || hit.description || "" });
          }
        }
        albums = albums.slice(0, 3);
      } else {
        // Enforcement dell'intento (client, non affidato al prompt).
        albums = suggested.slice();
        if (exclude) albums = albums.filter((a) => !sameAlbum(a, exclude));
        if (pin) albums = [pin, ...albums.filter((a) => !sameAlbum(a, pin))];
        albums = albums.slice(0, 3);
      }

      if (albums.length === 0) {
        setError(
          fromFavorites
            ? "Nessuno dei tuoi salvati sembra adatto a questa atmosfera. Prova un'altra atmosfera o passa alle nuove scoperte."
            : "Nessun album verificato trovato per questa ricerca. Prova a riformulare."
        );
        setLoading(false);
        return;
      }

      commitView({
        promptText,
        label: label || "",
        albums,
        subs: fromFavorites
          ? []
          : normalizeSubfilters(parsed.subfilters, {
              query: intent ?? baseIntentRef.current,
              activeLabel: label || "",
              prev: filtersActive,
              exclude: filtersActive,
            }),
        url,
        histMode,
        intent,
        extra: { source: src, atmoKey, activeFilters: filtersActive },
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
    setSource("web");
    setActiveAtmo("");
    setActiveFilters([]);
    setConstraintEditing(false);
    const albums = pickMonoliti();
    lastSearchRef.current = {
      promptText: MONOLITI_PROMPT_BASE,
      label: "Monoliti",
      intent: MONOLITI_PROMPT_BASE,
      atmoKey: "",
    };
    commitView({
      promptText: MONOLITI_PROMPT_BASE,
      label: "Monoliti",
      albums,
      subs: normalizeSubfilters(albums.map((a) => ({ label: a.genre, kind: "genre" }))),
      url: `${window.location.pathname}?r=monoliti`,
      histMode,
      intent: MONOLITI_PROMPT_BASE,
      extra: { monoliti: true, activeFilters: [] },
    });
    setError("");
  }

  async function submitFree() {
    const q = query.trim();
    // Una ricerca digitata riparte sempre dalle nuove scoperte, senza vincoli.
    setSource("web");
    setActiveAtmo("");
    setActiveFilters([]);
    setConstraintEditing(false);
    if (!q) {
      showMonoliti();
      return;
    }

    const sim = detectSimilarity(q);
    if (sim) {
      runSearch(
        `qualcosa di affine a «${sim.reference}», stessa area di gusto ma dischi diversi. NON proporre «${sim.reference}»`,
        { label: q, intent: q, exclude: sim.reference }
      );
      return;
    }

    if (looksLikeTitle(q)) {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError("");
      setExpandedKey(null);
      scrollPendingRef.current = true;
      setViewNonce((n) => n + 1);

      let lookup = null;
      try {
        const ctrl = new AbortController();
        const killer = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch("/.netlify/functions/album-lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({ query: q }),
        });
        clearTimeout(killer);
        lookup = await res.json();
      } catch {
        lookup = null;
      }
      if (reqId !== reqIdRef.current) return;

      if (lookup && lookup.mode === "exact" && lookup.album && lookup.album.title) {
        const a = lookup.album;
        const pin = {
          artist: a.artist,
          title: a.title,
          genre: a.genre || "",
          year: a.year || "",
          description: a.description || "",
        };
        runSearch(
          `due album interi affini a «${a.title}» di ${a.artist}, per chi ha appena ascoltato quel disco; NON riproporre «${a.title}»`,
          { label: q, intent: q, pin, exclude: { artist: a.artist, title: a.title } }
        );
        return;
      }
    }

    runSearch(q, { label: q, intent: q });
  }

  // Contesto (ora/giorno/stagione), prima visita e variante del saluto: tutto
  // lato client e nello stesso effetto, così il titolo si assesta in un colpo solo.
  useEffect(() => {
    setCtx(getContext());
    setUseBackGreeting(Math.random() < BACK_GREETING_ODDS);
    try {
      setFirstVisit(!window.localStorage.getItem(HOME_SEEN_KEY));
    } catch {
      /* storage non disponibile: nessun benvenuto, nessun danno */
    }
  }, []);

  // Il benvenuto vale per chi la Home l'ha davvero vista a riposo: chi arriva
  // dritto su un risultato (`/?atmo=`, `/?mood=`) lo troverà al prossimo giro.
  useEffect(() => {
    if (!firstVisit || searchActive) return;
    try {
      window.localStorage.setItem(HOME_SEEN_KEY, "1");
    } catch {
      /* noop */
    }
  }, [firstVisit, searchActive]);

  // Ultimi salvati per la Home + aggiornamento quando cambiano i preferiti
  useEffect(() => {
    setRecent(getLibrary());
    function onFav() {
      setRecent(getLibrary());
    }
    window.addEventListener("ft:favorite-changed", onFav);
    return () => window.removeEventListener("ft:favorite-changed", onFav);
  }, []);

  // Al mount: usa la selezione del giorno se c'è, altrimenti generane una nuova
  // e fissala. Il meteo che arriva dopo NON rimescola (stabilità giornaliera).
  useEffect(() => {
    if (!ctx) return;
    const cached = loadDailyFeatured();
    if (cached) {
      setFeatured(cached);
      return;
    }
    const picks = pickFeatured(ctx, 12, 0, weather);
    setFeatured(picks);
    saveDailyFeatured(picks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);

  function reshuffleFeatured() {
    if (!ctx) return;
    const salt = Math.floor(Math.random() * 1e9);
    const picks = pickFeatured(ctx, 12, salt, weather);
    setFeatured(picks);
    saveDailyFeatured(picks); // la nuova selezione resta fissa per il resto della giornata
  }

  const recentSorted = useMemo(
    () =>
      [...recent]
        .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
        .slice(0, 12),
    [recent]
  );

  // --- Meteo: dimensione extra della vetrina. Nessuna richiesta all'avvio. ---
  const geoAskedRef = useRef(false);

  function fetchWeatherOnce() {
    if (geoAskedRef.current || !("geolocation" in navigator)) return;
    geoAskedRef.current = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        try {
          window.localStorage.setItem("fuoritraccia_geo", "granted");
        } catch {
          /* noop */
        }
        setGeoState("granted");
        const lat = Math.round(pos.coords.latitude * 10) / 10;
        const lon = Math.round(pos.coords.longitude * 10) / 10;
        fetch("/.netlify/functions/weather", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lon }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && d.tag) setWeather(d);
          })
          .catch(() => {});
      },
      () => {
        try {
          window.localStorage.setItem("fuoritraccia_geo", "denied");
        } catch {
          /* noop */
        }
        setGeoState("denied");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  }

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGeoState("unsupported");
      return;
    }
    let stored = null;
    try {
      stored = window.localStorage.getItem("fuoritraccia_geo");
    } catch {
      /* noop */
    }
    if (stored === "denied") {
      setGeoState("denied");
      return;
    }
    let cancelled = false;
    (async () => {
      let perm = "prompt";
      try {
        if (navigator.permissions?.query) {
          const p = await navigator.permissions.query({ name: "geolocation" });
          perm = p.state;
        }
      } catch {
        /* noop */
      }
      if (cancelled) return;
      setGeoState(perm);
      if (perm === "granted" || stored === "granted") fetchWeatherOnce();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      /* noop */
    }
  }

  // Scroll automatico ai risultati — non sul tasto indietro
  useEffect(() => {
    if (!scrollPendingRef.current) return;
    scrollPendingRef.current = false;
    const el = scrollAnchorRef.current;
    if (!el) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }))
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
    const atmoParam = params.get("atmo");
    const sourceParam = params.get("source") === "favorites" ? "favorites" : "web";
    const moodParam = params.get("mood");
    const rParam = params.get("r");
    const atmo = atmoParam ? getAtmosphere(atmoParam) : null;

    if (atmo) {
      const variant = pickAtmospherePrompt(atmoParam);
      runSearch(variant, {
        label: atmo.label,
        history: "replace",
        intent: variant,
        atmoKey: atmoParam,
        source: sourceParam,
      });
    } else if (sourceParam === "favorites") {
      // "Scegli per me": nessuna atmosfera, il sistema sceglie tra i salvati
      runSearch(FAV_ANY_PROMPT, {
        label: "Dai tuoi salvati",
        history: "replace",
        intent: "i tuoi preferiti",
        source: "favorites",
      });
    } else if (moodParam) {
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
      // L'overlay dettaglio si sta chiudendo: consuma la sua voce di history
      // ma i risultati a schermo sono già quelli giusti — non rifare nulla.
      if (window.__ftAlbumOpen) return;
      const ft = e.state?.ftSearch;
      if (ft?.albums?.length) applyState(ft);
      else if (!e.state?.ftOverlay) clearToStart();
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyState, clearToStart]);

  // Rilancia la ricerca corrente (stesso mood/atmosfera/sorgente) con un nuovo
  // set di vincoli cumulativi.
  function rerunWithFilters(nextFilters) {
    const ls = lastSearchRef.current;
    if (!ls) return;
    runSearch(ls.promptText, {
      label: ls.label,
      intent: ls.intent,
      atmoKey: ls.atmoKey,
      source,
      filtersActive: nextFilters,
      avoid: (results || []).map((a) => a.title),
      history: "replace",
    });
  }

  // Sottofiltro = toggle: tap per attivare, tap per disattivare. Più vincoli
  // attivi si combinano (tutti insieme) nel prompt IA.
  function toggleFilter(label) {
    const norm = label.toLowerCase();
    const next = activeFilters.some((f) => f.toLowerCase() === norm)
      ? activeFilters.filter((f) => f.toLowerCase() !== norm)
      : [...activeFilters, label];
    rerunWithFilters(next);
  }

  // "+ altro": il vincolo digitato si comporta come un sottofiltro attivo in più.
  function applyFreeConstraint(text) {
    const t = text.trim();
    setConstraintEditing(false);
    if (!t) return;
    if (activeFilters.some((f) => f.toLowerCase() === t.toLowerCase())) return;
    rerunWithFilters([...activeFilters, t]);
  }

  // Toggle "Nuove scoperte" / "Dai tuoi salvati": rifà l'ultima ricerca cambiando
  // sorgente. I sottofiltri sono un concetto della modalità web → si azzerano.
  function switchSource(next) {
    const ls = lastSearchRef.current;
    if (!ls || next === source) return;
    runSearch(ls.promptText, {
      label: ls.label,
      intent: ls.intent,
      atmoKey: ls.atmoKey,
      history: "replace",
      source: next,
    });
  }

  // In modalità "salvati": una pill atmosfera cambia il mood di base tra i preferiti.
  function pickAtmoInFavorites(key) {
    const a = getAtmosphere(key);
    runSearch(pickAtmospherePrompt(key), {
      label: a ? a.label : "",
      intent: a ? a.label : key,
      atmoKey: key,
      source: "favorites",
    });
  }

  function retry() {
    const ls = lastSearchRef.current;
    if (ls) {
      runSearch(ls.promptText, {
        label: ls.label,
        intent: ls.intent,
        atmoKey: ls.atmoKey,
        source,
        filtersActive: activeFilters,
      });
    } else {
      submitFree();
    }
  }

  function backToHome() {
    clearToStart();
    setQuery("");
    try {
      window.history.pushState(null, "", window.location.pathname);
    } catch {
      /* noop */
    }
  }

  // Titolo della Home: benvenuto alla prima visita, altrimenti saluto (orario o
  // "Bentornato") col nome quando lo conosciamo.
  const baseGreeting =
    useBackGreeting || !ctx ? "Bentornato" : GREETING[ctx.slot] || "Bentornato";
  const headline = firstVisit
    ? "Benvenuto"
    : firstName
      ? `${baseGreeting}, ${firstName}`
      : baseGreeting;

  // ----------------------------------------------------------------
  // Barra di ricerca compatta — condivisa da stato idle e attivo
  // ----------------------------------------------------------------
  const searchBar = (
    <div className="flex items-center gap-2 rounded-pill bg-paper-sunk px-4 h-12 max-w-xl transition-shadow focus-within:shadow-[0_0_0_2px_rgba(36,28,21,0.22)]">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px] text-ink-muted shrink-0" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submitFree()}
        placeholder="Racconta un'atmosfera, un momento, un disco…"
        aria-label="Cerca musica"
        className="ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-ink placeholder:text-ink-muted"
      />
      {voiceSupported && (
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? "Interrompi dettatura" : "Dettatura vocale"}
          className={`tap shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition ${
            listening ? "bg-accent text-accent-ink motion-safe:animate-pulse" : "text-ink-muted hover:text-ink"
          }`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px]" aria-hidden="true">
            <rect x="9" y="3" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        </button>
      )}
      {query && (
        <button
          type="button"
          onClick={submitFree}
          disabled={loading}
          className="tap shrink-0 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 h-8 disabled:opacity-50"
        >
          Cerca
        </button>
      )}
    </div>
  );

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      {searchActive ? (
        <>
          <button
            onClick={backToHome}
            className="tap flex items-center gap-1.5 text-[13px] font-semibold text-ink-muted hover:text-ink mb-4"
          >
            <span aria-hidden="true">←</span> Home
          </button>
          {searchBar}

          <div ref={scrollAnchorRef} className="scroll-mt-4" />

          {activeLabel && (
            <h1 className="text-screen-title text-ink mt-6">{activeLabel}</h1>
          )}

          {(hasResults || loading || error === "__no_favorites__") && lastSearchRef.current && (
            <div className="mt-4 inline-flex rounded-pill bg-paper-sunk p-1" style={{ gap: 4 }}>
              {[
                ["web", "Nuove scoperte"],
                ["favorites", "Dai tuoi salvati"],
              ].map(([val, txt]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => switchSource(val)}
                  disabled={loading}
                  aria-pressed={source === val}
                  className={`tap rounded-pill px-3.5 py-1.5 text-[13px] font-semibold transition disabled:opacity-50 ${
                    source === val
                      ? "bg-accent text-accent-ink"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {txt}
                </button>
              ))}
            </div>
          )}

          {hasResults && source === "favorites" && (
            <ChipRow>
              {ATMOSPHERES.map((a) => (
                <Chip
                  key={a.key}
                  selected={activeAtmo === a.key}
                  disabled={loading}
                  onClick={() => pickAtmoInFavorites(a.key)}
                >
                  {a.label}
                </Chip>
              ))}
            </ChipRow>
          )}

          {hasResults && source !== "favorites" && (
            <ChipRow>
              {activeFilters.map((f) => (
                <Chip
                  key={`af-${f}`}
                  selected
                  deselectable
                  disabled={loading}
                  onClick={() => toggleFilter(f)}
                >
                  {f}
                </Chip>
              ))}
              {subfilters.map((s) => (
                <Chip
                  key={`sf-${s.label}`}
                  disabled={loading}
                  onClick={() => toggleFilter(s.label)}
                >
                  {s.label}
                </Chip>
              ))}
              {constraintEditing ? (
                <ChipInput
                  onCommit={applyFreeConstraint}
                  onCancel={() => setConstraintEditing(false)}
                />
              ) : (
                <Chip disabled={loading} onClick={() => setConstraintEditing(true)}>
                  + altro
                </Chip>
              )}
            </ChipRow>
          )}

          {error === "__no_favorites__" ? (
            <div className="mt-8 rounded bg-paper-card p-6 max-w-prose">
              <p className="text-row-title text-ink mb-2">Non hai ancora salvati</p>
              <p className="text-sm text-ink-body mb-4">
                Salva qualche disco durante la scoperta e potrai ripescarlo per atmosfera.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/scopri"
                  className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
                >
                  Vai a Scopri
                </a>
                <button
                  onClick={() => switchSource("web")}
                  className="tap rounded-pill bg-paper-sunk text-ink text-[13px] font-semibold px-4 py-2"
                >
                  Nuove scoperte
                </button>
              </div>
            </div>
          ) : error ? (
            <div className="mt-8 rounded bg-paper-card p-6 max-w-prose">
              <p className="text-row-title text-ink mb-2">Non ha funzionato</p>
              <p className="text-sm text-ink-body mb-4">{error}</p>
              <button
                onClick={retry}
                className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
              >
                Riprova
              </button>
            </div>
          ) : null}

          {loading && <SearchSkeleton count={hasResults ? results.length : 3} />}

          {!loading && hasResults && (
            <div
              key={`res-${viewNonce}`}
              className="ft-rise mt-7 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-6"
            >
              {results.map((album, i) => (
                <div
                  key={`${album.artist}-${album.title}`}
                  className={i === 0 ? "col-span-2 sm:col-span-1" : ""}
                >
                  <MediaCard
                    album={album}
                    subtitle={album.artist}
                    coverIndex={i}
                    featured={i === 0}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div
            className={`flex items-baseline justify-between gap-4 ${
              firstVisit ? "mb-2.5" : "mb-4"
            }`}
          >
            <h1 className="text-screen-title sm:text-screen-title-lg text-ink">
              {headline}
            </h1>
            <a
              href="/scopri"
              className="tap text-[13px] font-semibold text-accent-text hover:text-accent shrink-0"
            >
              Esplora
            </a>
          </div>

          {firstVisit && (
            <p className="text-[15px] leading-relaxed text-ink-body max-w-prose mb-5">
              Qui non si cercano canzoni, si cercano dischi. Racconta un'atmosfera,
              un momento, un disco appena finito — ne escono tre album interi,
              verificati uno per uno.
            </p>
          )}

          {searchBar}

          <div className="mt-8 stagger">
            {featured.length > 0 && (
              <CardRow
                title="Consigliati per te"
                action={
                  <button
                    onClick={reshuffleFeatured}
                    className="tap text-[13px] font-medium text-ink-muted hover:text-ink shrink-0"
                  >
                    Rimescola
                  </button>
                }
              >
                {featured.map((a, i) => (
                  <MediaCard
                    key={`${a.artist}-${a.title}`}
                    album={{ ...a, description: a.blurb }}
                    subtitle={a.artist}
                    coverIndex={i}
                    width="w-40 sm:w-44"
                  />
                ))}
              </CardRow>
            )}

            {recentSorted.length > 0 && (
              <CardRow
                title="Salvati di recente"
                action={
                  <a
                    href="/libreria"
                    className="tap text-[13px] font-medium text-ink-muted hover:text-ink shrink-0"
                  >
                    Vedi tutti
                  </a>
                }
              >
                {recentSorted.map((a, i) => (
                  <MediaCard
                    key={a.id || `${a.artist}-${a.title}`}
                    album={a}
                    subtitle={a.artist}
                    coverIndex={i}
                    width="w-40 sm:w-44"
                  />
                ))}
              </CardRow>
            )}

            <CardRow
              title="Generi in evidenza"
              action={
                <a
                  href="/scopri"
                  className="tap text-[13px] font-medium text-ink-muted hover:text-ink shrink-0"
                >
                  Tutti i generi
                </a>
              }
            >
              {GENRES.slice(0, 8).map((g, i) => (
                <GenreTile
                  key={g.slug}
                  href={`/?mood=${encodeURIComponent(g.mood)}`}
                  label={g.name}
                  tone={toneForIndex(i)}
                  width="w-40 sm:w-44"
                />
              ))}
            </CardRow>
          </div>

          {ctx && geoState === "prompt" && !weather && featured.length > 0 && (
            <button
              onClick={fetchWeatherOnce}
              className="tap mt-6 text-[13px] text-ink-muted hover:text-accent-text"
            >
              Usa il meteo per i consigli
            </button>
          )}
        </>
      )}
    </div>
  );
}
