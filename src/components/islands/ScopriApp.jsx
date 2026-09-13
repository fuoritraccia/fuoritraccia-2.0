import { useState, useEffect, useRef, useCallback } from "react";
import VinylLoader from "./VinylLoader";
import ScopriResultCard from "./ScopriResultCard";
import GenreTile from "./GenreTile";
import { pickMonoliti } from "../../data/genres";
import { MOSTRA_TOGGLE_SORGENTE } from "../../data/features";
import { listFavorites } from "../../lib/library";
import { getAuthState } from "../../lib/auth";
import { ATMOSPHERES, SURPRISE_PROMPT, getAtmosphere, pickAtmospherePrompt } from "../../data/atmospheres";

/**
 * L'evento immersivo: /scopri a schermo intero (BaseLayout `immersive`).
 * È qui che vive TUTTA la logica di ricerca — spostata da SearchApp.jsx
 * (rimosso), che stava su `/`, invariata riga per riga: riconoscimento
 * intento, chiamate a Gemini/Discogs, sottofiltri, dedup, history. Cambia
 * solo il layout: stato idle (ricerca + atmosfere + sorpresa) o attivo
 * (tre risultati pari, in riga da `sm` in su, uno sotto l'altro su mobile).
 *
 * Tre inneschi arrivano già con `?atmo=`/`?mood=`/`?r=`/`?source=` in URL
 * (tap su un'atmosfera/genere in Home, "I monoliti", la barra di ricerca di
 * Home che rimanda qui) — l'effetto di avvio più giù li legge e mostra i
 * risultati subito, esattamente come faceva SearchApp su `/`. Il tap sulla
 * voce "Scopri" della bottom nav arriva invece senza parametri: resta idle.
 */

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
- "albums": CINQUE album reali e verificabili, mai singoli, mai brani sciolti, in ordine di pertinenza decrescente. I primi tre sono la proposta vera; gli ultimi due sono riserve altrettanto valide, da usare se qualcuno dei primi non fosse disponibile.
- "subfilters": 5-8 leve per cambiare i PROSSIMI 3 risultati rispetto a quelli qui sopra. Ogni voce è un oggetto {"label":"...","kind":"..."}:
  * kind "genre" = un sotto-genere o una scena più circoscritta (es. "post-bop", "shoegaze britannico")
  * kind "era"   = un'epoca precisa (es. "anni '70", "primi 2000")
  * kind "axis"  = uno spostamento lungo una dimensione (es. "più ruvido", "più strumentale", "meno conosciuti", "più recenti")
  Includi 3-5 voci genre/era e 2-3 voci axis. Etichette brevi (1-3 parole), minuscole, diverse tra loro,
  niente aggettivi generici, niente nomi di artisti o album, niente cose già vere di tutti e 3 gli album qui sopra.
  Dammi solo leve davvero pertinenti: meglio 5 calzanti che 8 forzate.`;

/**
 * FASE 1 — le direzioni musicali.
 *
 * Il problema che risolve: con una sola domanda "dammi 3 album per questo
 * mood" il modello converge sempre sul centroide piu' ovvio. Per "giornata al
 * mare" usciva l'estate radiofonica e mai il reggae, che pure ci sta benissimo.
 * Non era il prompt a essere povero: era la domanda a permettergli di restare
 * dov'era comodo.
 *
 * Come funziona: una chiamata piccola chiede sei direzioni coerenti con la
 * richiesta, se ne pescano TRE a caso e la chiamata vera chiede un album per
 * ciascuna. La diversita' smette di essere una speranza affidata al prompt e
 * diventa un vincolo scritto nella domanda.
 *
 * Il costo: le sei direzioni di ogni atmosfera restano in cache, quindi dal
 * secondo tap in poi la chiamata in piu' sparisce. E la casualita' sta in
 * QUALI tre si pescano, per cui la stessa atmosfera toccata due volte da'
 * risultati diversi senza spendere nulla.
 *
 * L'interfaccia non cambia: l'utente tocca un'atmosfera e riceve tre dischi,
 * come sempre.
 */
const DIRECTIONS_COUNT = 6;

const DIRECTIONS_SYSTEM = `Data una richiesta dell'utente, elenca ${DIRECTIONS_COUNT} generi o sotto-generi musicali DIVERSI TRA LORO che potrebbero risponderle bene.
Se la richiesta nomina GIA' un genere, una scena, un artista o un'epoca precisa, la direzione l'ha data l'utente: le sei direzioni devono restare DENTRO quel perimetro (sotto-generi, scene, filoni, annate di quel genere) e non allargarsi altrove.
Solo se la richiesta e' generica (un'atmosfera, un momento della giornata, un contesto d'ascolto) allarga il campo: includi opzioni meno ovvie ma comunque coerenti (per dire: reggae, dub, afrobeat, bossa nova, jazz, folk, musiche popolari di altri paesi), NON limitarti ai generi che il linguaggio comune associa per primi alla richiesta, e copri famiglie sonore lontane tra loro — se una e' elettronica, un'altra sia acustica; se una e' anglosassone, un'altra non lo sia; varia anche le epoche.
Usa nomi che un ascoltatore normale riconosce (reggae, bossa nova, cantautorato italiano, soul, folk...): niente micro-generi da specialisti.
Etichette brevi (1-3 parole), minuscole. Niente nomi di artisti, niente titoli di album.
Rispondi solo con JSON: {"direzioni":["...","..."]}`;

// Cache a livello di MODULO, come coverCache: sopravvive ai cambi pagina
// perche' le view transition rimontano le isole ma non ricaricano il contesto JS.
const direzioniCache = new Map();

function chiaveRicerca(atmoKey, promptText) {
  return atmoKey ? `atmo:${atmoKey}` : `q:${String(promptText).trim().toLowerCase()}`;
}

/** Ripulisce la lista del modello: etichette brevi, uniche, non vuote. */
function pulisciDirezioni(list) {
  const viste = new Set();
  const out = [];
  for (const d of Array.isArray(list) ? list : []) {
    const t = String(d || "").trim().toLowerCase().replace(/^["'•\-\s]+|["'\s]+$/g, "");
    if (!t || t.length > 36 || viste.has(t)) continue;
    viste.add(t);
    out.push(t);
  }
  return out.slice(0, DIRECTIONS_COUNT);
}

/** Tre a caso: e' qui che sta la varieta' fra due tap sulla stessa atmosfera. */
function pescaTre(tutte) {
  const copia = [...tutte];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia.slice(0, 3);
}

/**
 * Dischi gia' mostrati in questa sessione, per richiesta. Senza, la stessa
 * atmosfera ridava spesso gli stessi titoli canonici anche cambiando
 * direzione. Si azzera ricaricando: e' memoria di sessione, non una preferenza.
 */
const vistiInSessione = new Map();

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
    `Scegli fino a 5 album da QUESTA LISTA (solo da questa, non aggiungerne altri) ` +
    `che rispondono meglio a quella richiesta, in ordine di pertinenza: i primi tre sono la proposta, gli altri due riserve. Se meno di 3 sono adatti, restituisci solo quelli.\n` +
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

function moodHref(text) {
  return `/scopri?mood=${encodeURIComponent(text)}`;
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

export default function ScopriApp() {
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

  const baseIntentRef = useRef(""); // intento originale dell'utente (non cresce col drill-down)
  const lastSearchRef = useRef(null); // { promptText, label, intent, atmoKey } — per rieseguire cambiando sorgente
  const reqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const scrollPendingRef = useRef(false);
  const stageRef = useRef(null); // contenitore scrollabile — anche perno dello swipe-to-close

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
        vaga: !!ft.vaga,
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

  /** FASE 1: solo etichette. Nessun album, quindi niente verifica Discogs. */
  async function fetchDirections(promptText) {
    const res = await fetch("/.netlify/functions/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        verifyAlbums: false,
        payload: {
          systemInstruction: { parts: [{ text: DIRECTIONS_SYSTEM }] },
          contents: [{ parts: [{ text: `Richiesta dell'utente: "${promptText}".` }] }],
          // Alta di proposito: qui serve ventaglio, non la risposta "giusta".
          generationConfig: { responseMimeType: "application/json", temperature: 0.95 },
        },
      }),
    });
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error("Risposta vuota");
    const parsed = JSON.parse(raw.replace(/```json/gi, "").replace(/```/g, "").trim());
    return pulisciDirezioni(parsed.direzioni);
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
      noRetry = false,
      artistOnly = "",
      vaga = false,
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
    lastSearchRef.current = { promptText, label, intent: intent ?? baseIntentRef.current, atmoKey, vaga };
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
      // I preferiti stanno sull'account: da sloggati non c'è nessun pool da
      // cui pescare, e lo diciamo invece di mostrare "non hai ancora salvati".
      library = await listFavorites();
      if (library.length === 0) {
        if (intent != null) baseIntentRef.current = intent;
        setResults(null);
        setSubfilters([]);
        setActiveLabel(label || "");
        setLoading(false);
        setError(getAuthState().user ? "__no_favorites__" : "__login_required__");
        return;
      }
    }

    // FASE 1. Solo per le nuove scoperte "libere": se l'utente ha gia' espresso
    // vincoli suoi (sottofiltri, "+ altro") o sta cercando album simili a un
    // disco preciso, la direzione ce l'ha gia' e aggiungerne altre tre
    // significherebbe soffocare la richiesta.
    let direzioni = [];
    const chiaveV = chiaveRicerca(atmoKey, promptText);
    // Le direzioni servono quando la richiesta e' VAGA: un'atmosfera, o un
    // mood scritto a mano. Se l'utente ha nominato un artista o un disco
    // preciso, la direzione l'ha gia' data lui e aggiungerne tre a caso fa
    // uscire dischi che non c'entrano niente.
    //
    // Chi lo stabilisce e' `avviaRicercaLibera`, che passa `vaga` solo dopo
    // aver sentito `album-lookup`. QUI non si puo' usare `looksLikeTitle`:
    // quella e' un pre-filtro volutamente generoso ("vale la pena chiedere a
    // album-lookup?"), dove un falso positivo costa una chiamata e viene
    // corretto subito dopo. Come guardia delle direzioni lo stesso falso
    // positivo spegne in silenzio il motore della varieta', e succedeva su
    // frasi normalissime: "giornata di sole in spiaggia" e "giornata al mare"
    // sono <= 5 parole e non contengono nessuna parola di MOOD_WORDS_RE,
    // quindi passavano per titoli. Le direzioni non si sono MAI accese dalla
    // barra di ricerca — solo toccando le 8 atmosfere, che hanno `atmoKey`.
    const richiestaVaga = !artistOnly && (Boolean(atmoKey) || vaga);
    if (!fromFavorites && !filtersActive.length && !pin && !exclude && richiestaVaga) {
      let tutte = direzioniCache.get(chiaveV);
      if (!tutte) {
        try {
          tutte = await fetchDirections(promptText);
          if (reqId !== reqIdRef.current) return;
          if (tutte.length >= 3) direzioniCache.set(chiaveV, tutte);
        } catch {
          tutte = [];
        }
      }
      if (reqId !== reqIdRef.current) return;
      // Se la fase 1 tace non si blocca niente: si fa la ricerca di sempre.
      if (tutte && tutte.length >= 3) direzioni = pescaTre(tutte);
    }

    const direzioniLine = direzioni.length
      ? ` I primi tre album devono coprire una direzione musicale ciascuno, in questo ordine: ${direzioni
          .map((d) => `"${d}"`)
          .join(", ")}. Ogni album deve appartenere davvero alla sua direzione e restare coerente con la richiesta di partenza; le due riserve finali possono venire da una qualsiasi delle tre.`
      : "";

    // Ai titoli da evitare si aggiungono quelli gia' mostrati in sessione per
    // questa stessa richiesta.
    if (!fromFavorites) {
      const gia = vistiInSessione.get(chiaveV);
      if (gia && gia.length) {
        const insieme = new Set(avoid.map((t) => String(t).toLowerCase()));
        avoid = avoid.concat(gia.filter((t) => !insieme.has(String(t).toLowerCase())));
      }
    }

    const avoidLine = avoid.length
      ? ` Evita di riproporre: ${avoid.map((t) => `"${t}"`).join(", ")}.`
      : "";
    const prompt = fromFavorites
      ? favoritesPrompt(promptText, library, filtersActive)
      : `Un utente cerca musica descrivendo così il suo mood/richiesta: "${promptText}".` +
        `${direzioniLine}${filterClause(filtersActive)}${avoidLine}\n${RESPONSE_SCHEMA_HINT}`;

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
            generationConfig: {
              responseMimeType: "application/json",
              // Esplicita: il default della function resta 0.0 per gli altri
              // usi (pannello IA, chat), che sono compiti fattuali. Qui serve
              // varieta'. I salvati restano deterministici: il pool e' gia'
              // ristretto a quello che l'utente possiede.
              ...(fromFavorites ? {} : { temperature: 0.85 }),
            },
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
        // Discogs verifica che il disco ESISTA, non che sia di quell'artista:
        // cercando "artista titolo" un accostamento sbagliato puo' passare lo
        // stesso. Qui si controlla il nome, come si fa per l'intento negli
        // altri rami — l'enforcement non si affida al prompt.
        if (artistOnly) {
          const voluto = normStr(artistOnly);
          albums = albums.filter((a) => {
            const av = normStr(a.artist);
            return av === voluto || av.includes(voluto) || voluto.includes(av);
          });
        }
        if (exclude) albums = albums.filter((a) => !sameAlbum(a, exclude));
        if (pin) albums = [pin, ...albums.filter((a) => !sameAlbum(a, pin))];
        albums = albums.slice(0, 3);
      }

      // A mani vuote quasi mai e' il genere a essere povero: sono i vincoli
      // accumulati. La memoria di sessione brucia in fretta i titoli ovvi di
      // una direzione stretta, e il modello non trova piu' niente che li eviti
      // tutti. Misurato: "rilassante" + cantautorato italiano da' Tenco,
      // De André, Bersani senza problemi — il vicolo cieco era l'esclusione.
      if (albums.length === 0 && !fromFavorites && avoid.length && !noRetry) {
        vistiInSessione.delete(chiaveV);
        runSearch(promptText, {
          label,
          history: histMode,
          intent,
          pin,
          exclude,
          source: src,
          atmoKey,
          filtersActive,
          artistOnly,
          vaga,
          avoid: [],
          noRetry: true,
        });
        return;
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

      if (!fromFavorites) {
        const prima = vistiInSessione.get(chiaveV) || [];
        // Tetto a 12: oltre, il prompt si allunga e il modello inizia a
        // rifiutare tutto invece di cercare piu' lontano.
        vistiInSessione.set(chiaveV, [...prima, ...albums.map((a) => a.title)].slice(-12));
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
        extra: { source: src, atmoKey, activeFilters: filtersActive, vaga },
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
      vaga: false,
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

  /**
   * Percorso unico di una ricerca in testo libero, da qualunque parte arrivi
   * il testo: la barra di /scopri, la barra della Home o un link con `?mood=`
   * / `?r=`. Prima esisteva solo per la barra di qui, e l'entrata cambiava il
   * significato della richiesta: lo stesso testo scritto in Home non veniva
   * classificato affatto, quindi "album di Calcutta" digitato li' non trovava
   * il percorso per artista, e al reload di una ricerca lo perdeva comunque.
   *
   * E' anche l'unico posto che sa dire se la richiesta e' VAGA: lo sa perche'
   * ha sentito `album-lookup`, non perche' ha contato le parole.
   */
  async function avviaRicercaLibera(q, { label = q, history: histMode = "push" } = {}) {
    // Una ricerca digitata riparte sempre dalle nuove scoperte, senza vincoli.
    setSource("web");
    setActiveAtmo("");
    setActiveFilters([]);
    setConstraintEditing(false);
    if (!q) {
      showMonoliti(histMode);
      return;
    }

    const sim = detectSimilarity(q);
    if (sim) {
      runSearch(
        `qualcosa di affine a «${sim.reference}», stessa area di gusto ma dischi diversi. NON proporre «${sim.reference}»`,
        { label, intent: q, exclude: sim.reference, history: histMode }
      );
      return;
    }

    if (looksLikeTitle(q)) {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError("");
      setExpandedKey(null);
      if (histMode === "push") {
        scrollPendingRef.current = true;
        setViewNonce((n) => n + 1);
      }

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

      // Richiesta per ARTISTA. Prima non esisteva: "album di Calcutta" veniva
      // classificata come mood e finiva nella ricerca per atmosfera, che
      // restituiva dischi senza alcun rapporto con l'artista chiesto.
      if (lookup && lookup.mode === "artist" && lookup.artist) {
        runSearch(
          `i tre album più rappresentativi di ${lookup.artist}: dischi interi realmente pubblicati da ${lookup.artist}, non di altri artisti, non raccolte di vari autori`,
          { label, intent: q, artistOnly: lookup.artist, history: histMode }
        );
        return;
      }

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
          { label, intent: q, pin, exclude: { artist: a.artist, title: a.title }, history: histMode }
        );
        return;
      }
    }

    // Se si arriva qui, `album-lookup` ha risposto "mood" (o non c'era motivo
    // di interpellarlo): nessun artista, nessun disco preciso. E' la richiesta
    // vaga per cui esistono le direzioni musicali.
    runSearch(q, { label, intent: q, history: histMode, vaga: true });
  }

  function submitFree() {
    return avviaRicercaLibera(query.trim());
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

  // Avvio: ripristina da history.state, oppure ?mood= / ?r= / ?atmo= / ?source=.
  // Se l'URL arriva già con uno di questi (tap su un'atmosfera/genere in Home,
  // "I monoliti", la barra di Home) i risultati partono subito; se arriva senza
  // (tap sulla voce "Scopri" della bottom nav) si resta nello stato idle.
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
      avviaRicercaLibera(moodParam, { label: "", history: "replace" });
    } else if (rParam === "monoliti") {
      showMonoliti("replace");
    } else if (rParam) {
      const t = rParam.replace(/-/g, " ");
      avviaRicercaLibera(t, { label: "", history: "replace" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tasto indietro/avanti del browser
  useEffect(() => {
    function onPop(e) {
      // L'overlay dettaglio si sta chiudendo: consuma la sua voce di history
      // ma i risultati a schermo sono già quelli giusti — non rifare nulla.
      if (window.__ftAlbumOpen) return;
      // I popstate della stessa pagina arrivano come `ft:popstate` dallo script
      // di shell in BaseLayout, che li intercetta prima del router di Astro
      // (vedi commento lì): lo stato viaggia in `detail` invece che in `state`.
      const st = e.type === "ft:popstate" ? e.detail?.state : e.state;
      const ft = st?.ftSearch;
      if (ft?.albums?.length) applyState(ft);
      else if (!st?.ftOverlay) clearToStart();
    }
    window.addEventListener("ft:popstate", onPop);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("ft:popstate", onPop);
      window.removeEventListener("popstate", onPop);
    };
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
      vaga: ls.vaga,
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
      vaga: ls.vaga,
      history: "replace",
      source: next,
    });
  }

  // Tap su un'atmosfera dallo stato idle: stessa cosa che fa l'effetto di avvio
  // quando l'URL arriva con `?atmo=`, ma senza navigare — siamo già qui.
  // `runSearch` spinge comunque `?atmo=<key>` nella history, quindi reload e
  // tasto indietro si comportano come se ci fossi arrivato da un link.
  function pickAtmo(key) {
    const a = getAtmosphere(key);
    const variant = pickAtmospherePrompt(key);
    runSearch(variant, {
      label: a ? a.label : "",
      intent: variant,
      atmoKey: key,
      source: "web",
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
        vaga: ls.vaga,
        source,
        filtersActive: activeFilters,
      });
    } else {
      submitFree();
    }
  }

  // Chiude l'evento e torna alla Home: è una pagina diversa adesso (non un
  // semplice reset di stato locale), quindi una navigazione vera — la stessa
  // che chiude anche col tasto indietro del browser, così l'animazione di
  // chiusura (la copertina che rientra nella custodia) parte sempre.
  function closeEvent() {
    window.location.href = "/";
  }

  // --- Swipe verso il basso per chiudere ---------------------------------
  // Il gesto NON deve mai rubare lo scroll dei risultati. Tre fasi distinte:
  //
  //   ARMA    A) il tocco parte nei primi GRAB_ZONE px dello stage (la fascia
  //              della X e dell'header: è la "maniglia"), oppure
  //           B) lo stage è già in cima (scrollTop <= 0).
  //   IMPEGNA solo se il movimento è verticale verso il basso e supera la
  //           soglia della via da cui è partito. Via B chiede molto di più:
  //           un flick corto in cima resta scroll nativo e non fa nulla.
  //   CONFERMA per distanza, oppure per velocità con distanza minore.
  //
  // `preventDefault()` viene chiamato SOLO dopo l'impegno: finché il gesto è
  // ambiguo, lo scroll del browser lavora indisturbato. Prima invece si armava
  // ovunque (`scrollTop` era sempre 0 perché lo stage non era un contenitore
  // scrollabile) e bastava trascinare in giù per essere buttati fuori.
  //
  // Ascoltatori nativi, non le prop onTouch* di React: quelle sono passive di
  // default e `preventDefault()` non avrebbe effetto.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const GRAB_ZONE = 80; // fascia alta che si comporta da maniglia
    const ENGAGE_GRAB = 14; // px per impegnarsi partendo dalla maniglia
    const ENGAGE_TOP = 56; // px per impegnarsi partendo dal contenuto in cima
    const CONFIRM_DIST = 130; // px: chiude comunque
    const FLICK_SPEED = 0.55; // px/ms
    const FLICK_DIST = 70; // px minimi perché un flick veloce valga
    const DAMPING = 0.6; // il trascinamento "pesa"

    const drag = {
      active: false,
      engaged: false,
      fromGrab: false,
      startX: 0,
      startY: 0,
      lastY: 0,
      lastT: 0,
      speed: 0,
    };

    function reset() {
      drag.active = false;
      drag.engaged = false;
    }

    function settle() {
      el.style.transition = "transform .28s var(--ease-out)";
      el.style.transform = "translate3d(0, 0, 0)";
      setTimeout(() => {
        el.style.transition = "";
      }, 300);
    }

    function onStart(e) {
      if (e.touches.length !== 1) return reset();
      const t = e.touches[0];
      const fromGrab = t.clientY - el.getBoundingClientRect().top <= GRAB_ZONE;
      // Fuori dalla maniglia si arma solo se non c'è scroll da consumare.
      if (!fromGrab && el.scrollTop > 0) return reset();
      drag.active = true;
      drag.engaged = false;
      drag.fromGrab = fromGrab;
      drag.startX = t.clientX;
      drag.startY = t.clientY;
      drag.lastY = t.clientY;
      drag.lastT = e.timeStamp;
      drag.speed = 0;
    }

    function onMove(e) {
      if (!drag.active) return;
      const t = e.touches[0];
      const dx = t.clientX - drag.startX;
      const dy = t.clientY - drag.startY;

      if (!drag.engaged) {
        // Verticale verso il basso? Altrimenti è scroll o gesto orizzontale:
        // molla la presa e non tornare più su questo tocco.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.4) return reset();
        const need = drag.fromGrab ? ENGAGE_GRAB : ENGAGE_TOP;
        if (dy < need) return; // ancora ambiguo: lo scroll nativo resta libero
        // Se nel frattempo il contenuto si è mosso, non era un pull: era scroll.
        if (!drag.fromGrab && el.scrollTop > 0) return reset();
        drag.engaged = true;
      }

      const dt = e.timeStamp - drag.lastT;
      if (dt > 0) {
        drag.speed = (t.clientY - drag.lastY) / dt;
        drag.lastY = t.clientY;
        drag.lastT = e.timeStamp;
      }

      e.preventDefault();
      el.style.transform = `translate3d(0, ${dy * DAMPING}px, 0)`;
    }

    function onEnd(e) {
      if (!drag.engaged) return reset();
      const t = e.changedTouches[0];
      const dy = t.clientY - drag.startY;
      const flick = drag.speed >= FLICK_SPEED && dy >= FLICK_DIST;
      reset();
      if (dy >= CONFIRM_DIST || flick) {
        closeEvent();
        return;
      }
      settle();
    }

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  // Esc chiude l'evento — stesso affordance della X e dello swipe.
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && !window.__ftAlbumOpen) closeEvent();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ----------------------------------------------------------------
  // Barra di ricerca — condivisa da stato idle e attivo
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
        placeholder="Qualcosa di specifico…"
        aria-label="Cerca musica"
        className="ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-ink placeholder:text-ink-muted"
      />
      {voiceSupported && (
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? "Interrompi dettatura" : "Dettatura vocale"}
          className={`tap shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition ${
            listening ? "bg-accent text-accent-ink motion-safe:animate-pulse" : "text-ink-secondary hover:text-ink"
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

  const closeButton = (
    <button
      onClick={closeEvent}
      aria-label="Chiudi, torna alla Home"
      className="tap fixed z-20 top-[max(14px,env(safe-area-inset-top))] left-4 w-9 h-9 rounded-full bg-paper-card/90 backdrop-blur-sm text-ink-muted hover:text-ink flex items-center justify-center"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-[18px] h-[18px]" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );

  return (
    <div ref={stageRef} className="scopri-stage max-w-content mx-auto">
      {closeButton}

      <div className="px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8 pb-16">
        {searchActive ? (
          <>
            <div className="scopri-stage-header -mx-5 sm:-mx-6 lg:-mx-10 px-5 sm:px-6 lg:px-10 pb-4">
              <div className="pl-11">{searchBar}</div>

              <div ref={scrollAnchorRef} className="scroll-mt-4" />

              {activeLabel && (
                <h1 className="text-screen-title text-ink mt-5">{activeLabel}</h1>
              )}

              {/* Il toggle è spento da `MOSTRA_TOGGLE_SORGENTE`: "Dai tuoi salvati"
                  si raggiunge da Libreria → "Scegli per me". Le vie d'uscita verso
                  le nuove scoperte, più sotto, restano — chi arriva da lì deve
                  poter uscire. */}
              {MOSTRA_TOGGLE_SORGENTE &&
                (hasResults ||
                loading ||
                error === "__no_favorites__" ||
                error === "__login_required__") &&
                lastSearchRef.current && (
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
            </div>

            {error === "__login_required__" ? (
              <div className="mt-8 rounded bg-paper-card p-6 max-w-prose">
                <p className="text-row-title text-ink mb-2">I preferiti sono nell'account</p>
                <p className="text-sm text-ink-muted mb-4">
                  Accedi per far scegliere un disco tra quelli che hai salvato.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent("ft:auth-required"))
                    }
                    className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
                  >
                    Accedi
                  </button>
                  <button
                    onClick={() => switchSource("web")}
                    className="tap rounded-pill bg-paper-sunk text-ink text-[13px] font-semibold px-4 py-2"
                  >
                    Nuove scoperte
                  </button>
                </div>
              </div>
            ) : error === "__no_favorites__" ? (
              <div className="mt-8 rounded bg-paper-card p-6 max-w-prose">
                <p className="text-row-title text-ink mb-2">Non hai ancora salvati</p>
                <p className="text-sm text-ink-muted mb-4">
                  Salva qualche disco durante la scoperta e potrai ripescarlo per atmosfera.
                </p>
                <button
                  onClick={() => switchSource("web")}
                  className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
                >
                  Nuove scoperte
                </button>
              </div>
            ) : error ? (
              <div className="mt-8 rounded bg-paper-card p-6 max-w-prose">
                <p className="text-row-title text-ink mb-2">Non ha funzionato</p>
                <p className="text-sm text-ink-muted mb-4">{error}</p>
                <button
                  onClick={retry}
                  className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
                >
                  Riprova
                </button>
              </div>
            ) : null}

            {loading && <VinylLoader playing />}

            {!loading && hasResults && (
              <div
                key={`res-${viewNonce}`}
                className="ft-rise mt-8 grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-6"
              >
                {results.map((album, i) => (
                  <ScopriResultCard key={`${album.artist}-${album.title}`} album={album} index={i} />
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="pl-11 text-screen-title sm:text-screen-title-lg text-ink">
              Scegli la tua atmosfera
            </h1>
            <p className="pl-11 text-[15px] leading-relaxed text-ink-muted max-w-prose mt-1.5 mb-6">
              Dimmi cosa cerchi o come ti senti, ti proporrò tre album.
            </p>

            {searchBar}

            {/* Le atmosfere sono la via principale: vengono prima. `onSelect`
                fa partire la ricerca qui dentro invece di navigare — siamo già
                su /scopri, navigare farebbe cadere e risalire lo stage per una
                ricerca in-place. L'href resta per tastiera e "apri in nuova
                scheda", e runSearch aggiorna comunque l'URL a ?atmo=. */}
            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ATMOSPHERES.map((a) => (
                <GenreTile
                  key={a.key}
                  href={`/scopri?atmo=${a.key}`}
                  onSelect={() => pickAtmo(a.key)}
                  label={a.label}
                  sublabel={a.gloss}
                  bgClass={a.bgClass}
                />
              ))}
            </div>

            {/* La puntina chiude la schermata: è la via di fuga per chi non
                vuole scegliere, non l'offerta principale. */}
            <a
              href={moodHref(SURPRISE_PROMPT)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                runSearch(SURPRISE_PROMPT, { label: "", intent: SURPRISE_PROMPT, vaga: true });
              }}
              className="tap group relative block mt-10 overflow-hidden rounded bg-genre-brick text-accent-ink"
            >
              <span
                aria-hidden="true"
                className="absolute -right-10 -top-6 w-40 h-40 rotate-12 bg-surprise-tape opacity-90"
              />
              <span
                aria-hidden="true"
                className="absolute right-6 top-4 rotate-6 bg-paper text-ink font-mono text-[10px] font-bold uppercase tracking-[0.18em] px-2.5 py-1"
              >
                a sorpresa
              </span>
              <span className="relative block px-6 py-7 sm:px-8 sm:py-9">
                <span className="block text-2xl sm:text-3xl font-extrabold [text-wrap:balance] max-w-[16ch]">
                  Fidati della puntina
                </span>
                <span className="block text-[13px] text-accent-ink/80 mt-2 max-w-[42ch]">
                  Un disco eclettico, fuori dagli schemi, che difficilmente avresti cercato da solo.
                </span>
              </span>
            </a>
          </>
        )}
      </div>
    </div>
  );
}
