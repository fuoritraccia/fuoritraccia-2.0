import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import AlbumCard from "./AlbumCard";
import SearchSkeleton from "./SearchSkeleton";
import { pickMonoliti } from "../../data/genres";
import { getContext, pickFeatured } from "../../data/featured";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

// --- Riconoscimento d'intento (client, deterministico) ---
// Formule di somiglianza: se presenti, il riferimento X NON va mostrato.
// "come" è ammesso solo dopo un sostantivo, per non catturare "come stai".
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

// Vocabolario tipico di una frase-mood breve (non un titolo): se una query
// corta lo contiene, non vale la pena del giro in più su album-lookup.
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

function safeGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key, val) {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    /* noop */
  }
}

const ATMOSPHERES = [
  { emoji: "⚡", label: "Carica", prompt: "Musica ad alto ritmo, adrenalinica ed energizzante. Rock, Metal, Punk, Hip-Hop tirato, Elettronica spinta o Pop ritmato." },
  { emoji: "🛋️", label: "Rilassante", prompt: "Musica morbida, avvolgente, acustica o soffusa. Neo-Soul, Jazz serale, Folk acustico, Lo-Fi, R&B o Slow Pop." },
  { emoji: "🎧", label: "Concentrata", prompt: "Musica strumentale, ipnotica o priva di parti vocali invasive. Ambient, Post-Rock, Classica contemporanea, Minimal Techno o Lo-Fi Beats." },
  { emoji: "🍹", label: "Allegra", prompt: "Groove travolgenti, ritmi ballabili e sonorità solari. House, Funk, Nu-Disco, Pop radiofonico, Reggaeton o Latin Groove." },
  { emoji: "🌌", label: "Introspettiva", prompt: "Musica espansiva e immersiva, viaggi sonori mentali, atmosfere psichedeliche o progressive, testi filosofici o onirici. Prog rock, psichedelia, space rock, art rock — pensa a un ascolto ad occhi chiusi, non a una canzone di sottofondo." },
  { emoji: "🎲", label: "Stupiscimi", prompt: "Sorprendimi con un genere o un'epoca inaspettata, lontana dal mainstream. Qualcosa di eclettico, imprevedibile, fuori dagli schemi soliti — un disco che difficilmente avrei scoperto da solo." },
];

// Presentazione delle 6 atmosfere (glossa + catalogo + dettaglio "collage").
// Parallelo a ATMOSPHERES per indice: label, ordine e prompt NON cambiano.
const MOOD_UI = [
  { code: "FT-101 · lato A", gloss: "Batteria avanti, tempi alti, niente pause per pensarci.", tone: "carica", tilt: "-0.5deg" },
  { code: "02 · FT-102", gloss: "Ambient tiepido, chitarre morbide, volume basso.", tone: "tacca", tilt: "0.4deg" },
  { code: "03 · FT-103", gloss: "Ripetizione, minimalismo, nessuna voce a distrarre.", tone: "blue", tilt: "-0.3deg" },
  { code: "04 · FT-104", gloss: "Fiati, ritmi in levare, dischi che sorridono.", tone: "bollino", tilt: "0.55deg" },
  { code: "05 · FT-105", gloss: "Voci sole, registrazioni ravvicinate, ascolto a occhi chiusi.", tone: "matita", tilt: "-0.6deg" },
  { code: "06 · FT-106", gloss: "Un disco che non avresti cercato. Fidati della puntina.", tone: "sorpresa", tilt: "0.35deg" },
];

function MoodCard({ atmo, ui, onPick, disabled }) {
  const carica = ui.tone === "carica";
  const surface =
    ui.tone === "blue"
      ? "bg-paper-card text-ink lg:bg-blue lg:text-blue-ink" // blu solo su desktop (mobile: carta + dettagli blu)
      : ui.tone === "sorpresa"
      ? "bg-accent text-accent-ink"
      : "bg-paper-card text-ink";
  const metaColor =
    ui.tone === "blue" ? "text-blue lg:text-mustard" : ui.tone === "sorpresa" ? "text-[#FBE6C9]" : "text-ink-muted";
  const glossColor =
    ui.tone === "blue" ? "text-ink-secondary lg:text-blue-body" : ui.tone === "sorpresa" ? "text-[#FBE6C9]" : "text-ink-secondary";

  const metaEl = (
    <span className={`relative block font-mono text-[9.5px] lg:text-[11px] uppercase tracking-[0.14em] ${metaColor}`}>
      {ui.code}
    </span>
  );

  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      style={{ "--tilt": ui.tilt }}
      className={`group relative overflow-hidden border border-ink shadow-[5px_5px_0_#DCCDB2] lg:shadow-mood p-4 lg:p-6 text-left transition disabled:opacity-50 rotate-[var(--tilt)] hover:rotate-0 hover:shadow-[9px_9px_0_#DCCDB2] motion-reduce:rotate-0 motion-reduce:transition-none ${surface}`}
    >
      {/* dettaglio collage — uno per card; su mobile resta solo la fascetta di "Stupiscimi" (+ il numero di "Carica") */}
      {carica && (
        <span className="absolute top-0 left-0 w-9 h-9 lg:w-14 lg:h-14 bg-accent border-r border-b border-ink flex items-center justify-center font-mono text-[10px] lg:text-xs font-bold text-accent-ink">01</span>
      )}
      {ui.tone === "tacca" && (
        <span aria-hidden="true" className="hidden lg:block absolute left-6 right-6 top-[-11px] h-9 border border-ink border-t-0 rounded-[0_0_220px_220px] bg-paper"></span>
      )}
      {ui.tone === "bollino" && (
        <span aria-hidden="true" className="hidden lg:flex absolute top-[-13px] right-[-13px] w-[66px] h-[66px] bg-mustard border border-ink rounded-full -rotate-6 items-center justify-center text-center font-mono text-[10px] font-bold leading-tight text-ink">€ 12,00<br />USATO</span>
      )}
      {ui.tone === "sorpresa" && (
        <span aria-hidden="true" className="absolute top-2 right-[-26px] w-[110px] lg:top-2.5 lg:right-[-34px] lg:w-[150px] py-1 lg:py-[5px] bg-paper border-y border-ink rotate-[34deg] text-center font-mono text-[9px] lg:text-[10.5px] font-bold uppercase tracking-[0.12em] lg:tracking-[0.16em] text-ink">a sorpresa</span>
      )}

      {!carica && <div className={ui.tone === "tacca" ? "mt-4 lg:mt-6" : "mt-0 lg:mt-14"}>{metaEl}</div>}

      <span className={`relative block font-black text-[19px] lg:text-mood [font-stretch:100%] lg:[font-stretch:115%] leading-none ${carica ? "mt-10 lg:mt-16" : "mt-2.5 lg:mt-3"}`}>
        {atmo.label}
      </span>
      <span className={`relative block text-[12.5px] lg:text-[14.5px] leading-snug lg:leading-normal mt-2 lg:max-w-[230px] ${glossColor}`}>
        {ui.gloss}
      </span>

      {carica && (
        <span aria-hidden="true" className="hidden lg:block relative h-3.5 mt-4 bg-ink-stripes opacity-45"></span>
      )}
      {ui.tone === "blue" && (
        <span aria-hidden="true" className="flex items-center gap-2.5 mt-4 lg:mt-5">
          <span className="hidden lg:flex w-9 h-9 rounded-full border border-mustard items-center justify-center shrink-0">
            <span className="w-1 h-1 rounded-full bg-mustard"></span>
          </span>
          <span className="font-mono text-[10px] lg:text-[10.5px] uppercase tracking-[0.14em] text-blue lg:text-mustard">dead wax: “stay in”</span>
        </span>
      )}
      {ui.tone === "matita" && (
        <span aria-hidden="true" className="hidden lg:block mt-5 pt-3 border-t border-ink font-mono text-[10.5px] text-ink-muted">annotazione a matita: “da solo, la sera”</span>
      )}
      {ui.tone === "sorpresa" && (
        <span className="relative inline-block mt-4 lg:mt-5 border border-accent-ink px-2.5 py-1 font-mono text-[10px] lg:text-[10.5px] uppercase tracking-[0.14em]">pesca dal mucchio</span>
      )}

      {carica && <div className="mt-3.5">{metaEl}</div>}
    </button>
  );
}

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
  const [weather, setWeather] = useState(null); // { tag, condition, temp, isDay } — solo se disponibile
  const [geoState, setGeoState] = useState("unknown"); // unknown | prompt | granted | denied | unsupported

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

  async function runSearch(
    promptText,
    { label = "", history: histMode = "push", intent, pin = null, exclude = null } = {}
  ) {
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

      // Enforcement dell'intento (client, non affidato al prompt):
      // - exclude: l'album di riferimento non deve comparire
      // - pin: l'album verificato è forzato in prima posizione
      let albums = Array.isArray(parsed.albums) ? parsed.albums.slice() : [];
      if (exclude) albums = albums.filter((a) => !sameAlbum(a, exclude));
      if (pin) albums = [pin, ...albums.filter((a) => !sameAlbum(a, pin))];
      albums = albums.slice(0, 3);

      if (albums.length === 0) {
        setError("Nessun album verificato trovato per questa ricerca. Prova a riformulare.");
        setLoading(false);
        return;
      }

      commitView({
        promptText,
        label: label || "",
        albums,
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

  async function submitFree() {
    const q = query.trim();
    if (!q) {
      showMonoliti();
      return;
    }

    // 1) formula di somiglianza → il riferimento X non va mai mostrato
    const sim = detectSimilarity(q);
    if (sim) {
      runSearch(
        `qualcosa di affine a «${sim.reference}», stessa area di gusto ma dischi diversi. NON proporre «${sim.reference}»`,
        { label: q, intent: q, exclude: sim.reference }
      );
      return;
    }

    // 2) sembra il titolo di un album specifico → classifica + verifica, PRIMA
    //    della chiamata principale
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
      if (reqId !== reqIdRef.current) return; // superata da un'altra ricerca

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
      // non è un album verificabile → prosegui come mood (sotto)
    }

    // 3) mood
    runSearch(q, { label: q, intent: q });
  }

  // Contesto (ora/giorno/stagione) calcolato solo lato client
  useEffect(() => {
    setCtx(getContext());
  }, []);

  const featured = useMemo(
    () => (ctx ? pickFeatured(ctx, 3, featSalt, weather) : []),
    [ctx, featSalt, weather]
  );

  // --- Meteo: dimensione extra della vetrina. Nessuna richiesta all'avvio. ---
  const geoAskedRef = useRef(false);

  function fetchWeatherOnce() {
    if (geoAskedRef.current || !("geolocation" in navigator)) return;
    geoAskedRef.current = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        safeSet("fuoritraccia_geo", "granted");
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
          .catch(() => {
            /* Open-Meteo non risponde: si resta su data/ora, nessun errore */
          });
      },
      () => {
        // permesso negato: ricordalo, non chiedere mai più
        safeSet("fuoritraccia_geo", "denied");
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
    const stored = safeGet("fuoritraccia_geo");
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
        /* Permissions API assente: si resta su "prompt" */
      }
      if (cancelled) return;
      setGeoState(perm);
      // già concesso (qui o altrove): usa il meteo in silenzio, senza prompt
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
    const phrase = `Album simili a "${album.title}" di ${album.artist}, stesso genere/atmosfera ma dischi diversi. NON riproporre "${album.title}".`;
    runSearch(phrase, {
      label: `Simili a ${album.title}`,
      intent: phrase,
      exclude: { artist: album.artist, title: album.title },
    });
  }

  const btn = "tap transition"; // feedback al tocco immediato

  return (
    <div className="w-full">
      {/* RIGA OBI DI TESTATA — a tutta larghezza */}
      <div className="bg-blue text-paper border-b border-ink font-mono text-[10px] sm:text-xs uppercase tracking-[0.18em] px-5 sm:px-8 xl:px-[72px] py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <span>Lato A · selezione di album ed EP</span>
        <span className="hidden md:inline">Playlist non incluse</span>
        <span className="text-right">{hasResults ? "3 dischi · verificati su Discogs" : "Ed. 2026 — FT/LP"}</span>
      </div>

      <div className="max-w-content mx-auto px-5 sm:px-8 xl:px-[72px] pb-20 pt-9 sm:pt-[74px]">
        {/* Occhiello + titolo — solo prima di una ricerca */}
        {!searchActive && (
          <div className="max-w-[820px]">
            <p className="font-mono text-[11px] sm:text-[12.5px] uppercase tracking-[0.22em] text-accent-text mb-3 sm:mb-[18px]">
              Scoperta musicale
            </p>
            <h1 className="font-black text-[42px] sm:text-display [font-stretch:112%] [text-wrap:pretty] m-0">
              Cosa ti va di ascoltare?
            </h1>
          </div>
        )}

        {/* CAMPO DI RICHIESTA LIBERA — "bustina" */}
        <div className={`relative ${searchActive ? "mt-2" : "mt-8 sm:mt-11"}`}>
          {/* striscia OBI */}
          <span aria-hidden="true" className="absolute left-[-8px] sm:left-[-16px] top-[-14px] sm:top-[-26px] bottom-[-14px] sm:bottom-[-26px] w-11 sm:w-[74px] bg-mustard border border-ink -rotate-[1.2deg] flex items-center justify-center">
            <span className="font-mono text-[10px] sm:text-xs font-bold uppercase tracking-[0.28em] text-ink [writing-mode:vertical-rl] rotate-180 whitespace-nowrap">
              Obi · richiesta libera
            </span>
          </span>
          {/* timbro — solo desktop */}
          <span aria-hidden="true" className="hidden lg:flex flex-col absolute right-8 top-[-40px] z-[2] w-[132px] h-[132px] border-strong border-accent-text rounded-full -rotate-12 items-center justify-center text-center bg-paper/60">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] leading-tight text-accent-text">
              Verificato<br />Discogs<br />—<br />FT · MMXXVI
            </span>
          </span>

          <div className="relative bg-paper-card border border-ink shadow-obi p-5 pl-[52px] sm:p-[30px] sm:pl-[92px]">
            <p className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-ink-muted mb-3 sm:mb-3.5">
              Bustina interna — richiesta libera
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
              <div className="flex-1 flex items-center gap-2 border-b-strong border-ink pb-2.5 sm:pb-3">
                {!query && (
                  <span aria-hidden="true" className="w-0.5 h-6 sm:h-7 bg-accent shrink-0"></span>
                )}
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitFree()}
                  aria-label="Richiesta libera"
                  className="flex-1 min-w-0 bg-transparent border-0 outline-none caret-accent text-base sm:text-lg text-ink"
                />
                {voiceSupported && (
                  <button
                    type="button"
                    onClick={toggleVoice}
                    aria-label={listening ? "Interrompi dettatura" : "Dettatura vocale"}
                    className={`${btn} shrink-0 h-8 px-2 border border-ink flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${
                      listening ? "bg-accent text-accent-ink motion-safe:animate-pulse" : "bg-paper text-ink-muted hover:text-ink"
                    }`}
                  >
                    <span aria-hidden="true" className="text-[8px]">●</span>
                    {listening ? "in ascolto" : "detta"}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={submitFree}
                disabled={loading}
                className={`${btn} shrink-0 h-[50px] sm:h-[60px] px-6 sm:px-[30px] bg-accent hover:bg-accent-hover border border-ink text-accent-ink font-black text-sm sm:text-base uppercase tracking-[0.1em] flex items-center justify-center gap-2.5 disabled:opacity-50`}
              >
                Cerca <span aria-hidden="true" className="text-lg sm:text-xl">→</span>
              </button>
            </div>

            {/* riga dead wax — solo desktop */}
            <div className="hidden lg:flex items-center gap-5 mt-[22px] font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <span className="border border-ink px-2.5 py-1">FT-A/1 ▵ inciso nel dead wax</span>
              <span className="flex-1 h-px bg-ink/25"></span>
              <span>33⅓ RPM</span>
            </div>
          </div>
        </div>

        {/* ATMOSFERE — posizione secondaria; su mobile spariscono nei risultati */}
        <div className={searchActive ? "hidden sm:block" : "block"}>
          <div className="flex items-baseline gap-3 sm:gap-5 mt-14 sm:mt-20 mb-5 sm:mb-[26px]">
            <h2 className="font-black text-[20px] sm:text-section [font-stretch:105%] m-0">
              …o parti da qui: che atmosfera cerchi?
            </h2>
            <span className="flex-1 h-px bg-ink"></span>
            <span className="hidden sm:inline font-mono text-[11.5px] uppercase tracking-[0.18em] text-ink-muted shrink-0">
              6 atmosfere
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-[26px]">
            {ATMOSPHERES.map((a, i) => (
              <MoodCard
                key={a.label}
                atmo={a}
                ui={MOOD_UI[i]}
                disabled={loading}
                onPick={() => runSearch(a.prompt, { label: a.label, intent: a.prompt })}
              />
            ))}
          </div>
        </div>

        {/* VETRINA CONTESTUALE — "In evidenza adesso", solo home, prima di una
            ricerca. Su mobile è un'isola che si apre al tap; su desktop sempre aperta. */}
        {!searchActive && ctx && featured.length > 0 && (
          <div className="ft-rise mt-10 sm:mt-14">
            <div className="flex items-center gap-3 sm:gap-4 font-mono text-[10px] sm:text-[11.5px] uppercase tracking-[0.16em] text-ink-muted">
              <span>In evidenza adesso ↓</span>
              <span className="flex-1 h-px bg-ink/30"></span>
              <span className="hidden sm:inline">
                {weather ? "3 album scelti per l'ora, la stagione e il meteo" : "3 album scelti per l'ora e la stagione"}
              </span>
            </div>

            {/* Testata isola — solo mobile */}
            <button
              onClick={() => setVetrinaOpen((o) => !o)}
              aria-expanded={vetrinaOpen}
              className="lg:hidden tap w-full bg-paper-card border border-ink px-4 py-3 mt-4 flex items-center justify-between gap-3 text-left"
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] min-w-0 truncate">
                <span className="text-ink">{ctx.label}</span>
                <span className="text-ink-muted"> · {featured.length} dischi per adesso</span>
              </span>
              <span
                aria-hidden="true"
                className={`shrink-0 transition-transform duration-300 ${vetrinaOpen ? "rotate-180 text-accent-text" : "text-ink-muted"}`}
              >▾</span>
            </button>

            <div className={`vetrina-panel ${vetrinaOpen ? "is-open" : ""}`}>
              <div>
                <div className="pt-4 lg:pt-5">
                  {/* Riga contestuale — desktop */}
                  <div className="hidden lg:flex items-baseline justify-between gap-3 mb-4">
                    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                      <span className="text-ink">{ctx.label}</span> · {ctx.hint}
                      {weather && <span className="text-ink"> · {weather.condition}</span>}
                    </p>
                    <div className="flex items-baseline gap-4 shrink-0">
                      {geoState === "prompt" && !weather && (
                        <button
                          onClick={fetchWeatherOnce}
                          className="tap font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted hover:text-accent-text"
                        >
                          + tieni conto del meteo
                        </button>
                      )}
                      <button
                        onClick={() => setFeatSalt((s) => s + 1)}
                        aria-label="Rimescola i consigli"
                        className="tap font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted hover:text-accent-text"
                      >
                        ↻ rimescola
                      </button>
                    </div>
                  </div>
                  {/* Rimescola — mobile, dentro il pannello */}
                  <div className="lg:hidden flex items-center justify-between gap-3 mb-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                    <span>
                      {geoState === "prompt" && !weather ? (
                        <button onClick={fetchWeatherOnce} className="tap hover:text-accent-text">
                          + meteo
                        </button>
                      ) : weather ? (
                        <span className="text-ink">{weather.condition}</span>
                      ) : (
                        <span />
                      )}
                    </span>
                    <button
                      onClick={() => setFeatSalt((s) => s + 1)}
                      aria-label="Rimescola i consigli"
                      className="tap hover:text-accent-text"
                    >
                      ↻ rimescola
                    </button>
                  </div>

                  <div
                    key={`feat-${featSalt}`}
                    className="ft-rise grid gap-4 sm:grid-cols-2 lg:grid-cols-3 items-start"
                  >
                    {featured.map((a, i) => {
                      const k = `${a.artist}-${a.title}`;
                      return (
                        <AlbumCard
                          key={k}
                          album={{ ...a, description: a.blurb }}
                          compact
                          index={i}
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

        {/* Ancora per lo scroll automatico ai risultati */}
        <div ref={scrollAnchorRef} className="scroll-mt-4"></div>

        {/* SOTTOFILTRI */}
        {(hasResults || loading) && subfilters.length > 0 && (
          <div
            key={`sf-${viewNonce}`}
            className="ft-rise mt-10 sm:mt-12 flex flex-wrap items-center gap-2.5 sm:gap-3 font-mono text-[11px] sm:text-[11.5px] uppercase tracking-[0.12em]"
          >
            <span className="text-ink-muted">Scava dentro →</span>
            {subfilters.map((s) => {
              const lever = s.kind === "axis";
              return (
                <button
                  key={s.label}
                  onClick={() => refine(s.label)}
                  disabled={loading}
                  className={`${btn} border px-2.5 py-1.5 disabled:opacity-50 ${
                    lever ? "border-blue text-blue hover:bg-blue hover:text-paper" : "border-ink text-ink hover:bg-ink hover:text-paper"
                  }`}
                >
                  {lever && <span aria-hidden="true">↕ </span>}
                  {s.label}
                </button>
              );
            })}
          </div>
        )}

        {error && (
          <div className="mt-10 bg-paper-card border border-ink shadow-card p-6 max-w-prose">
            <p className="font-black text-section-sm sm:text-section mb-2">Non ha funzionato</p>
            <p className="font-mono text-sm text-ink-body mb-4">{error}</p>
            <button
              onClick={submitFree}
              className={`${btn} border border-ink px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] hover:bg-ink hover:text-paper`}
            >
              Riprova
            </button>
          </div>
        )}

        {/* Skeleton durante il caricamento */}
        {loading && <SearchSkeleton count={hasResults ? results.length : 3} />}

        {/* Risultati */}
        {!loading && hasResults && (
          <div key={`res-${viewNonce}`} className="ft-rise mt-9 sm:mt-11 flex flex-col gap-[26px]">
            {results.map((album, i) => {
              const key = `${album.artist}-${album.title}`;
              return (
                <AlbumCard
                  key={key}
                  album={album}
                  index={i}
                  expanded={expandedKey === key}
                  onToggle={() => setExpandedKey((k) => (k === key ? null : key))}
                  onFindSimilar={findSimilar}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
