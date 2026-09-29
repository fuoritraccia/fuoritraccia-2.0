import { useState, useEffect, useRef, useCallback } from "react";
import VinylLoader from "./VinylLoader";
import ScopriResultCard from "./ScopriResultCard";
import GenreTile from "./GenreTile";
import AuthButton from "./AuthButton";
import MusicChat from "./MusicChat";
import { pickMonoliti } from "../../data/genres";
import { MOSTRA_TOGGLE_SORGENTE, MOSTRA_CHAT_MUSICA } from "../../data/features";
import { REGOLA_VOCE } from "../../data/voce";
import { listFavorites } from "../../lib/library";
import { getAuthState } from "../../lib/auth";
import { readCover, writeCover } from "../../lib/coverCache";
import { leggiDirezioni, scriviDirezioni } from "../../lib/direzioniCache";
import { ATMOSPHERES, SURPRISE_PROMPT, getAtmosphere, pickAtmospherePrompt, atmosferePerOra } from "../../data/atmospheres";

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
- "subfilters": 5-6 leve per cambiare i PROSSIMI 3 risultati rispetto a quelli qui sopra. Ogni voce è un oggetto {"label":"...","kind":"..."}:
  * kind "genre" = un sotto-genere o una scena più circoscritta (es. "post-bop", "shoegaze britannico")
  * kind "era"   = un'epoca precisa (es. "anni '70", "primi 2000")
  Devono nascere DAI TRE ALBUM qui sopra: sono la mappa di dove si può andare partendo da lì.
  NON propormi spostamenti generici lungo una dimensione ("più ruvido", "più strumentale", "meno conosciuti", "più recenti"): quelli l'utente li scrive da sé nella barra, e scrivendoli è più preciso di un'etichetta.
  Etichette brevi (1-3 parole), minuscole, diverse tra loro,
  niente aggettivi generici, niente nomi di artisti o album, niente cose già vere di tutti e 3 gli album qui sopra.
  Dammi solo leve davvero pertinenti: meglio 4 calzanti che 6 forzate.

${REGOLA_VOCE}`;
// `REGOLA_VOCE` e' tornata qui il 2026-09-23. Era stata tolta due giorni prima
// sospettando che svuotasse i risultati: i log di Vercel hanno poi mostrato la
// causa vera, un 503 "high demand" di Google, che col prompt non c'entrava
// niente. Chi rilegge questa storia nel git log non ripeta la deduzione: una
// modifica al prompt puo' peggiorare i RISULTATI, non far FALLIRE la chiamata.
// La regola pero' e' rientrata piu' corta: "niente elenchi puntati e niente
// markdown" e' uscita da `voce.js`, perche' dentro un prompt che chiede un JSON
// di array contraddiceva il formato richiesto. Vedi la nota in `src/data/voce.js`.

/**
 * L'unica leva NON contestuale rimasta, e l'unica scritta da noi.
 *
 * Gli altri spostamenti lungo una dimensione ("più ruvido", "più recenti") sono
 * usciti insieme alla categoria `axis`: vocabolario chiuso che si ripeteva
 * identico a ogni ricerca, e che la barra fa meglio — digitando puoi essere più
 * preciso di un chip ("più strumentale ma non ambient").
 * Questa resta perché non è vocabolario: è una richiesta di prodotto che la
 * gente vuole e non pensa a scrivere.
 */
const LEVA_FISSA = "meno conosciuti";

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

/**
 * Quanto si aspetta la fase 1 prima di rinunciarci e cercare lo stesso.
 *
 * Basso di proposito, e più basso del tetto della ricerca vera (28s): le
 * direzioni sono un di più sulla varietà, non il risultato. Il modello qui
 * risponde di norma in 1-2 secondi perché gli si chiedono sei etichette, non
 * sei dischi verificati; se ci mette otto secondi vuol dire che la function è
 * in difficoltà, e in quel caso l'utente è servito meglio da tre album un po'
 * più ovvi che da un disco che gira a vuoto.
 */
const DIRECTIONS_TIMEOUT_MS = 8000;

const DIRECTIONS_SYSTEM = `Data una richiesta dell'utente, elenca ${DIRECTIONS_COUNT} generi o sotto-generi musicali DIVERSI TRA LORO che potrebbero risponderle bene.
Se la richiesta nomina GIA' un genere, una scena, un artista o un'epoca precisa, la direzione l'ha data l'utente: le sei direzioni devono restare DENTRO quel perimetro (sotto-generi, scene, filoni, annate di quel genere) e non allargarsi altrove.
Solo se la richiesta e' generica (un'atmosfera, un momento della giornata, un contesto d'ascolto) allarga il campo: includi opzioni meno ovvie ma comunque coerenti (per dire: reggae, dub, afrobeat, bossa nova, jazz, folk, musiche popolari di altri paesi), NON limitarti ai generi che il linguaggio comune associa per primi alla richiesta, e copri famiglie sonore lontane tra loro: se una e' elettronica, un'altra sia acustica; se una e' anglosassone, un'altra non lo sia; varia anche le epoche.
Usa nomi che un ascoltatore normale riconosce (reggae, bossa nova, cantautorato italiano, soul, folk...): niente micro-generi da specialisti.
Etichette brevi (1-3 parole), minuscole. Niente nomi di artisti, niente titoli di album.
Rispondi solo con JSON: {"direzioni":["...","..."]}`;

// La cache delle direzioni vive in `lib/direzioniCache.js`: era una Map a
// livello di modulo (sopravviveva ai cambi pagina ma non a un reload, e qui i
// reload veri capitano — "Nuova ricerca" fa `location.href = "/"`), quindi
// quasi ogni ricerca ripagava il round trip della fase 1. Ora le otto
// atmosfere restano in localStorage; vedi il file per il perché solo quelle.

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
        `- "${a.title}" di ${a.artist}${a.genre ? ` (${a.genre})` : ""}${a.year ? `, ${a.year}` : ""}`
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

// Solo leve CONTESTUALI. `axis` è uscito dalla lista e non è una svista: le
// voci di `history.state` scritte prima di questo cambio ne contengono ancora,
// e vanno scartate leggendole invece che disegnate.
const KINDS = new Set(["genre", "era"]);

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
    // Un tipo sconosciuto (o un `axis` d'archivio) non si traveste da "genre":
    // la voce si scarta, o tornerebbero dalla finestra le leve generiche
    // appena tolte dalla porta.
    if (obj.kind !== undefined && !KINDS.has(obj.kind)) continue;
    const kind = KINDS.has(obj.kind) ? obj.kind : "genre";
    const key = label.toLowerCase();
    if (seen.has(key) || excludeSet.has(key)) continue;
    if (key === activeLabel.toLowerCase() || key === query.toLowerCase()) continue;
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

function moodHref(text) {
  return `/?mood=${encodeURIComponent(text)}`;
}

/**
 * Precarica le copertine dei risultati MENTRE il disco gira, cosi' quando la
 * card si rivela il bitmap e' gia' nella cache del browser e non solo l'URL
 * e' noto. Senza, `AlbumCover` partiva al proprio mount — che coincide con
 * l'istante in cui testo/titolo sono gia' a schermo — e per un attimo il
 * riquadro restava vuoto in attesa della rete.
 *
 * Scrive nella STESSA cache di modulo che legge `AlbumCover`
 * (`readCover`/`writeCover`): quando la card monta, la trova gia' risolta e
 * non rifa' la richiesta. Se una copertina non risponde in tempo, il
 * `timeoutMs` la lascia al meccanismo esistente di `AlbumCover` (skeleton +
 * fade-in): questa funzione non introduce un fallback nuovo, e' solo un
 * anticipo di uno che c'e' gia'.
 */
/**
 * Quanto il reveal aspetta le copertine prima di mostrare le card comunque.
 *
 * **600ms non è un numero a caso: è meno di `EXIT_MS` (720ms), la durata della
 * risalita della puntina.** Quel gesto deve avvenire in ogni caso, quindi
 * finché l'attesa delle copertine ci sta dentro **non costa un millisecondo**:
 * è interamente nascosta da un'animazione che sarebbe successa lo stesso.
 * Era 2500ms, ed era la scelta sbagliata su entrambi i fronti: in produzione le
 * copertine ci mettono molto di più (nel caso peggiore osservato, 19 secondi),
 * quindi quel tetto si spendeva **per intero e senza risultato** — due secondi e
 * mezzo di disco che gira in più, e il riquadro della copertina vuoto lo stesso.
 * Il peggio dei due mondi. Chi lo rialza si assicuri che resti sotto `EXIT_MS`,
 * o torna a essere tempo che l'utente aspetta davvero.
 */
const COVER_PRELOAD_TIMEOUT_MS = 600;

function precaricaCopertine(albums, timeoutMs = COVER_PRELOAD_TIMEOUT_MS) {
  // `.catch(() => {})` non e' decorazione: questa promise governa `revealResults`
  // (vedi `onSettled` piu' sotto), e un singolo rifiuto — anche per una causa
  // impossibile da prevedere, come un carattere malformato in un titolo che fa
  // esplodere `encodeURIComponent` — bloccherebbe la rivelazione delle card PER
  // SEMPRE, non solo per il tempo del timeout. Meglio una copertina mancata che
  // un sito che non finisce mai di caricare.
  return Promise.all(
    (albums || []).map((a) => precaricaUnaCopertina(a?.artist, a?.title, timeoutMs))
  ).catch(() => {});
}

function precaricaUnaCopertina(artist, title, timeoutMs) {
  if (!artist || !title) return Promise.resolve();
  try {
    if (readCover(artist, title) !== undefined) return Promise.resolve(); // già nota
  } catch {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let fatto = false;
    const timer = setTimeout(finisci, timeoutMs);
    function finisci() {
      if (fatto) return;
      fatto = true;
      clearTimeout(timer);
      resolve();
    }
    // `encodeURIComponent` puo' lanciare (URIError) su un surrogato UTF-16
    // spaiato — capita con testo generato male. Qui siamo dentro l'executor
    // della Promise: un throw non catturato diventerebbe un rifiuto silenzioso
    // che il `.then` piu' sotto (in ScopriApp) non gestisce, bloccando
    // `revealResults` per sempre. Si intercetta e si tratta come "non trovata".
    let url;
    try {
      url = `/.netlify/functions/cover?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`;
    } catch {
      return finisci();
    }
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const found = (d && d.cover_url) || null;
        writeCover(artist, title, found);
        if (!found) return finisci();
        // Non solo l'URL: anche la cache HTTP del browser, cosi' l'<img>
        // vera che `AlbumCover` monterà al reveal la trova già scaricata.
        const img = new Image();
        img.onload = finisci;
        img.onerror = finisci;
        img.src = found;
      })
      .catch(finisci);
  });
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


/**
 * Interroga `album-lookup`. Sta qui fuori perché la usano in DUE punti: l'avvio
 * di una ricerca digitata e la barra quando una ricerca è già viva — lì serve
 * sapere se il testo è un affinamento o un disco preciso PRIMA di decidere
 * cosa farne.
 *
 * Non lancia mai: un errore di rete NON è una risposta, e chi chiama lo tratta
 * come "mood", che è il ramo conservativo (si affina, non si butta via il
 * thread).
 */
async function chiediLookup(q) {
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
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Quanti affinamenti si possono impilare su una stessa ricerca.
 *
 * Non è un numero tondo a caso: oltre i 4-5 vincoli dentro "rispetta INSIEME…"
 * il modello comincia a ignorarne qualcuno in silenzio, e i risultati sembrano
 * casuali invece che vincolati. Finché gli affinamenti erano solo chip da
 * toccare nessuno ci arrivava; con una barra di testo ci si arriva in fretta.
 * Al tetto NON si scarta l'ultimo arrivato senza dirlo: si avvisa e si tiene
 * il testo nella barra (vedi `aggiungiVincolo`).
 */
const MAX_VINCOLI = 5;

/**
 * Prima apertura di Scopri su questo dispositivo. Scopri si sfoglia anche da
 * sloggati, quindi la memoria e' del browser e non dell'account: chi pulisce i
 * dati del browser rivede l'intro una volta, ed e' un comportamento accettato.
 * Gemella di `fuoritraccia_home_seen` in HomeApp, tenuta separata apposta:
 * sono due schermate, e la Home non e' piu' la prima che si incontra.
 */
const SCOPRI_INTRO_KEY = "ft_scopri_intro_seen";

/** Esempi che girano nel placeholder della barra, nello stato idle. Servono a
 *  dire che si può scrivere QUALUNQUE cosa, non solo un genere: una scena,
 *  un ricordo, un paragone. Il terzo porta al percorso "simile a". */
const ESEMPI_RICERCA = [
  "Una sera di pioggia…",
  "Un viaggio in treno…",
  "Simile a Nick Drake…",
];
// CORTI apposta: su un telefono la barra ha ~235px di testo a 17px, cioè
// circa 24 caratteri, e un esempio tagliato a metà parola ("con un ro") è
// proprio il difetto che è stato tolto dalle card. Chi ne aggiunge uno lo
// tenga sotto quella misura.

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
  const [avvisoVincoli, setAvvisoVincoli] = useState(""); // tetto raggiunto / doppione
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  // Le atmosfere ordinate per l'ora del telefono: `null` finché il componente
  // non è montato. NON va calcolato in render: l'HTML di questa pagina esce
  // dal build, che non sa che ore sono per chi la apre né può rifare lo stesso
  // ordine casuale, e la differenza fra server e browser era un errore di
  // idratazione a ogni caricamento (React #418/#425/#423: isola ridisegnata
  // da zero). Nel frattempo la griglia mostra quattro sagome vuote della
  // stessa altezza, quindi quando le card arrivano non si sposta niente.
  const [ordineAtmo, setOrdineAtmo] = useState(null);
  const [altreAperte, setAltreAperte] = useState(false);
  // Indice dell'esempio mostrato come placeholder nello stato idle, e se il
  // campo ha il fuoco: gli esempi girano solo a campo vuoto e mai mentre ci
  // si sta scrivendo.
  const [esempio, setEsempio] = useState(0);
  const [campoAttivo, setCampoAttivo] = useState(false);
  // Il disco resta a schermo anche un attimo dopo che `loading` torna false:
  // la puntina deve uscire di scena. Diventa true solo quando VinylLoader
  // chiama `onSettled` — non appena i risultati arrivano.
  const [revealResults, setRevealResults] = useState(false);
  // Parte da false: il primo markup e' quello delle visite successive, cosi'
  // non si vede un lampo di testo lungo prima che il localStorage si legga.
  const [introPrimaVisita, setIntroPrimaVisita] = useState(false);

  // SEZIONE 2: la chat libera su temi musicali (`MusicChat.jsx`), in un
  // overlay sopra lo stage. Qui c'è solo l'aperto/chiuso e la voce di history
  // che lo accompagna: la Sezione 1 non condivide con lei nessuno stato.
  const [chatAperta, setChatAperta] = useState(false);
  const chatPushedRef = useRef(false);

  const baseIntentRef = useRef(""); // intento originale dell'utente (non cresce col drill-down)
  const lastSearchRef = useRef(null); // { promptText, label, intent, atmoKey } — per rieseguire cambiando sorgente
  const reqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const scrollPendingRef = useRef(false);
  const stageRef = useRef(null); // contenitore scrollabile — anche perno dello swipe-to-close
  // Promise del precaricamento copertine in corso: `VinylLoader.onSettled`
  // la attende prima di rivelare le card (vedi `precaricaCopertine`).
  const coverPreloadRef = useRef(Promise.resolve());

  const hasResults = Array.isArray(results) && results.length > 0;
  /**
   * Quando far tornare la TESTATA (barra di ricerca + "Nuova ricerca").
   *
   * `revealResults` da solo non basta, ed era un vicolo cieco vero: una
   * ricerca che finisce a mani vuote fa `setLoading(false)` senza risultati,
   * quindi il `VinylLoader` si smonta subito (la sua condizione è
   * `loading || (hasResults && !revealResults)`) e `onSettled` non viene
   * chiamato mai. `revealResults` resta `false` per sempre, e con lui spariva
   * la barra: a schermo restavano solo l'errore e "Riprova", che rilancia la
   * STESSA ricerca. Nessun modo di scriverne un'altra senza ricaricare la
   * pagina dal logotipo.
   *
   * Il motivo per cui la barra era legata a `revealResults` vale solo mentre
   * il disco è a schermo (niente deve comparirgli accanto e rimpicciolirlo a
   * metà animazione). Con un errore il disco non c'è più, quindi non c'è
   * niente da proteggere: la barra deve tornare.
   */
  const mostraTestata = revealResults || (!!error && !loading);
  const rimastiVincoli = MAX_VINCOLI - activeFilters.length;
  const searchActive = hasResults || loading || error;

  // Riparte da zero a ogni nuova ricerca, da qualunque punto del codice
  // arrivi `setLoading(true)` — non serve trovare e toccare ogni chiamata.
  useEffect(() => {
    if (loading) setRevealResults(false);
  }, [loading]);

  useEffect(() => {
    setOrdineAtmo(atmosferePerOra());
  }, []);

  // I placeholder girano solo nello stato idle, a campo vuoto e senza fuoco.
  // L'`aria-label` del campo resta fisso: chi usa uno screen reader sente
  // "Cerca musica", non una frase diversa ogni quattro secondi.
  useEffect(() => {
    if (searchActive || query || campoAttivo) return undefined;
    const t = setInterval(() => setEsempio((i) => (i + 1) % ESEMPI_RICERCA.length), 4000);
    return () => clearInterval(t);
  }, [searchActive, query, campoAttivo]);

  // La chiave si scrive subito, non alla chiusura dell'intro: a tenere il testo
  // a schermo per tutta questa visita e' lo stato React, non il localStorage.
  useEffect(() => {
    try {
      if (!window.localStorage.getItem(SCOPRI_INTRO_KEY)) {
        setIntroPrimaVisita(true);
        window.localStorage.setItem(SCOPRI_INTRO_KEY, String(Date.now()));
      }
    } catch {
      /* storage non disponibile: niente intro, nessun danno */
    }
  }, []);

  const applyState = useCallback((ft) => {
    reqIdRef.current++;
    baseIntentRef.current = ft.intent || ft.promptText || "";
    const filters = Array.isArray(ft.activeFilters) ? ft.activeFilters : [];
    coverPreloadRef.current = precaricaCopertine(ft.albums);
    setLoading(false);
    setError("");
    setResults(ft.albums && ft.albums.length ? ft.albums : null);
    setSubfilters(normalizeSubfilters(ft.subfilters, { exclude: filters }));
    setActiveLabel(ft.label || "");
    setSource(ft.source === "favorites" ? "favorites" : "web");
    setActiveAtmo(ft.atmoKey || "");
    setActiveFilters(filters);
    setAvvisoVincoli("");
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
    setAvvisoVincoli("");
    setExpandedKey(null);
    setViewNonce((n) => n + 1);
  }, []);

  function commitView({ promptText, label, albums, subs, url, histMode, intent, extra = {} }) {
    if (intent != null) baseIntentRef.current = intent;
    coverPreloadRef.current = precaricaCopertine(albums);
    setResults(albums);
    setSubfilters(subs);
    setActiveLabel(label);
    setExpandedKey(null);
    setAvvisoVincoli("");
    setViewNonce((n) => n + 1);
    setLoading(false);
    if (histMode !== "replace") scrollPendingRef.current = true;
    const entry = {
      ftSearch: { promptText, label, albums, subfilters: subs, intent: baseIntentRef.current, ...extra },
    };
    if (histMode === "replace") window.history.replaceState(entry, "", url);
    else window.history.pushState(entry, "", url);
  }

  /**
   * FASE 1: solo etichette. Nessun album, quindi niente verifica Discogs.
   *
   * **Ha un timeout SUO, ed è la riga che tiene in piedi tutto il resto.**
   * Questa è la PRIMA chiamata di rete di ogni ricerca vaga, e per un mese è
   * stata l'unica senza `AbortController`: se la function `gemini` non
   * rispondeva, l'`await` non si risolveva mai, non si arrivava nemmeno alla
   * ricerca vera (che un timeout ce l'ha, 28s) e `loading` restava `true` per
   * sempre — disco che gira all'infinito, nessun errore a schermo, nessun
   * risultato. Riprodotto in locale con la function finta che non risponde:
   * 35 secondi di caricamento immobile.
   * Il tetto è basso apposta (`DIRECTIONS_TIMEOUT_MS`): questa fase è un
   * miglioramento della varietà, non la ricerca. Se non risponde in fretta si
   * salta e si cerca lo stesso — chi ha chiesto tre dischi preferisce tre
   * dischi un po' più ovvi che una schermata bloccata.
   */
  async function fetchDirections(promptText) {
    const ctrl = new AbortController();
    const killer = setTimeout(() => ctrl.abort(), DIRECTIONS_TIMEOUT_MS);
    let res;
    try {
      res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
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
    } finally {
      clearTimeout(killer);
    }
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
    setAvvisoVincoli("");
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
      // Il try/catch è della stessa famiglia del timeout su `fetchDirections`:
      // ogni `await` prima del try principale, se scoppia, lascia `loading` a
      // true e il disco a girare per sempre. Qui un errore diventa un
      // messaggio, non una schermata bloccata.
      try {
        library = await listFavorites();
      } catch {
        setLoading(false);
        setError("Non riesco a leggere i tuoi salvati. Riprova tra poco.");
        return;
      }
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
      let tutte = leggiDirezioni(chiaveV);
      if (!tutte) {
        try {
          tutte = await fetchDirections(promptText);
          if (reqId !== reqIdRef.current) return;
          if (tutte.length >= 3) scriviDirezioni(chiaveV, tutte);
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

      // Sovraccarico del servizio di generazione: non e' un guasto nostro e
      // non e' una ricerca "andata male". Va detto com'e', o l'utente crede
      // che il sito sia rotto e smette di riprovare (successo davvero).
      if (data?.error?.motivo === "sovraccarico") {
        const e = new Error("sovraccarico");
        e.ftSovraccarico = true;
        throw e;
      }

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
        e?.ftSovraccarico
          ? "In questo momento ci sono troppe richieste e il servizio non risponde. Non è colpa tua: riprova fra un minuto."
          : e?.name === "AbortError"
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
    setAvvisoVincoli("");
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
  async function avviaRicercaLibera(q, { label = q, history: histMode = "push", lookupGia = null } = {}) {
    // Una ricerca digitata riparte sempre dalle nuove scoperte, senza vincoli.
    setSource("web");
    setActiveAtmo("");
    setActiveFilters([]);
    setAvvisoVincoli("");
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

      // `lookupGia`: chi chiama può aver già interrogato album-lookup — è il
      // caso della barra quando una ricerca è viva e deve sapere PRIMA se il
      // testo è un affinamento o un disco preciso. Senza, la stessa domanda
      // partirebbe due volte per la stessa frase.
      const lookup = lookupGia !== null ? lookupGia : await chiediLookup(q);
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

  /**
   * Invio dalla barra. Con una ricerca viva NON parte sempre una ricerca
   * nuova: se il testo è un affinamento, allunga il thread in corso.
   *
   * A decidere è il CLASSIFICATORE (`album-lookup`), non un'euristica di
   * testo — la stessa regola che il progetto già applica per scegliere come
   * trattare una frase digitata. Il perché sta tutto in un esempio: scrivere
   * "Calcutta" mentre si guardano dei risultati da "giornata al mare" è quasi
   * sempre una richiesta NUOVA; trattarla come affinamento darebbe musica da
   * spiaggia vagamente Calcutta, cioè un risultato sbagliato che sembra un
   * modello stupido. Al contrario "più ruvido" o "anni 70" non sono ricerche:
   * sono correzioni di rotta.
   *
   * Due scorciatoie evitano la chiamata di rete quando la risposta è certa:
   * una formula di somiglianza ("simile a X") è sempre una ricerca nuova,
   * perché parla di un disco preciso; e una frase che `looksLikeTitle` scarta
   * è sempre mood. Si interroga la rete solo nel mezzo, che è dove
   * l'ambiguità vive davvero.
   */
  async function submitFree() {
    const q = query.trim();
    if (!q) return avviaRicercaLibera(q);

    // Nessun thread da allungare: la barra fa quello che ha sempre fatto.
    // In modalità "dai tuoi salvati" i vincoli non esistono (li sostituiscono
    // le pill delle atmosfere), quindi lì un testo resta una ricerca nuova.
    const threadVivo = Boolean(lastSearchRef.current) && hasResults && source !== "favorites";
    if (!threadVivo) return avviaRicercaLibera(q);

    if (detectSimilarity(q)) return avviaRicercaLibera(q);
    if (!looksLikeTitle(q)) return aggiungiVincolo(q);

    setLoading(true);
    const lookup = await chiediLookup(q);
    const preciso =
      lookup &&
      ((lookup.mode === "artist" && lookup.artist) ||
        (lookup.mode === "exact" && lookup.album && lookup.album.title));

    // Il lookup si passa avanti: la classificazione è già stata pagata.
    if (preciso) return avviaRicercaLibera(q, { lookupGia: lookup });
    setLoading(false);
    return aggiungiVincolo(q);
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

  // Riporta in CIMA allo stage quando parte una ricerca nuova — non sul tasto
  // indietro.
  //
  // Prima era uno `scrollIntoView` sull'ancora dentro l'header sticky, e con il
  // loader a schermo pieno diventava un difetto: l'ancora vive in un elemento
  // `sticky`, quindi portarla "a inizio scrollport" scrolla finché l'header
  // raggiunge la sua posizione NATURALE — più in basso di quanto serva. Il
  // loader, che occupa tutto lo schermo sotto la barra del marchio, finiva
  // fuori vista, e all'arrivo dei risultati bisognava risalire a mano.
  // `scrollTop = 0` fa la cosa che serviva davvero (se stavi in fondo alla
  // griglia delle atmosfere, torni su) senza poter mai spingere niente oltre
  // il bordo.
  useEffect(() => {
    if (!scrollPendingRef.current) return;
    scrollPendingRef.current = false;
    const el = stageRef.current;
    if (!el) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el.scrollTo({ top: 0, behavior: "smooth" }))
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

  // --- SEZIONE 2: apertura e chiusura della chat ------------------------
  // Stesso patto dell'overlay dettaglio: all'apertura si spinge una voce
  // sentinella, così il tasto indietro chiude la chat invece di uscire dal
  // sito. `window.__ftChatOpen` è la guardia che dice all'effetto qui sotto
  // di ignorare QUEL popstate: senza, tornando indietro si rileggerebbe lo
  // stato `ftSearch` e si rifarebbe il rendering dei risultati sotto.
  const apriChat = useCallback(() => {
    window.__ftChatOpen = true;
    setChatAperta(true);
    try {
      window.history.pushState({ ftOverlay: true }, "");
      chatPushedRef.current = true;
    } catch {
      chatPushedRef.current = false;
    }
  }, []);

  const smontaChat = useCallback(() => {
    chatPushedRef.current = false;
    setChatAperta(false);
    // Come per l'overlay dettaglio: il flag cade solo dopo che TUTTI i
    // listener di questo popstate hanno girato — l'ordine fra isole non è
    // garantito, e se cadesse prima l'effetto qui sotto lo vedrebbe già false.
    setTimeout(() => {
      window.__ftChatOpen = false;
    }, 0);
  }, []);

  const chiudiChat = useCallback(() => {
    if (chatPushedRef.current) {
      try {
        window.history.back(); // → popstate → smontaChat
        return;
      } catch {
        /* noop */
      }
    }
    smontaChat();
  }, [smontaChat]);

  useEffect(() => {
    if (!chatAperta) return undefined;
    function onPop() {
      // Con la scheda di un disco aperta SOPRA la chat ci sono due voci di
      // history impilate, e il tasto indietro deve consumarne una sola: la
      // sua. `AlbumDetailOverlay` libera `__ftAlbumOpen` solo in un
      // `setTimeout(…, 0)`, quindi durante il giro sincrono dei listener è
      // ancora `true` ed è la prova che quel pop è suo. Senza questa riga un
      // "indietro" chiudeva scheda e chat insieme (misurato, non ipotizzato).
      if (window.__ftAlbumOpen) return;
      smontaChat();
    }
    function onKey(e) {
      if (e.key === "Escape") chiudiChat();
    }
    window.addEventListener("ft:popstate", onPop);
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("ft:popstate", onPop);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [chatAperta, smontaChat, chiudiChat]);

  // Tasto indietro/avanti del browser
  useEffect(() => {
    function onPop(e) {
      // L'overlay dettaglio o la chat si stanno chiudendo: consumano la loro
      // voce di history ma i risultati a schermo sono già quelli giusti —
      // non rifare nulla.
      if (window.__ftAlbumOpen || window.__ftChatOpen) return;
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
    const attivo = activeFilters.some((f) => f.toLowerCase() === norm);
    // Togliere è sempre permesso; il tetto vale solo in aggiunta, o si
    // resterebbe incastrati a cinque senza poterne cambiare nemmeno uno.
    if (!attivo && activeFilters.length >= MAX_VINCOLI) {
      setAvvisoVincoli(
        `Massimo ${MAX_VINCOLI} affinamenti: togline uno per aggiungerne un altro.`
      );
      return;
    }
    setAvvisoVincoli("");
    const next = attivo
      ? activeFilters.filter((f) => f.toLowerCase() !== norm)
      : [...activeFilters, label];
    rerunWithFilters(next);
  }

  /**
   * Aggiunge un affinamento e rilancia la ricerca in corso. È l'unico punto
   * d'ingresso del testo libero: il chip "+ altro" è stato tolto, perché due
   * modi per fare la stessa cosa a due centimetri di distanza erano solo da
   * spiegare.
   *
   * Al tetto non si scarta in silenzio l'ultimo arrivato — il modo più veloce
   * per far credere a qualcuno che il sito non lo ascolti. Si avvisa e si
   * lascia il testo nella barra, così non va perso e si può togliere un
   * vincolo prima di riprovare.
   */
  function aggiungiVincolo(text) {
    const t = String(text || "").trim();
    if (!t) return;
    if (activeFilters.some((f) => f.toLowerCase() === t.toLowerCase())) {
      setQuery("");
      setAvvisoVincoli("Quell'affinamento c'è già.");
      return;
    }
    if (activeFilters.length >= MAX_VINCOLI) {
      setAvvisoVincoli(
        `Massimo ${MAX_VINCOLI} affinamenti: togline uno per aggiungerne un altro.`
      );
      return;
    }
    setAvvisoVincoli("");
    setQuery("");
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
  /**
   * Abbandona il thread in corso e torna allo stato idle. È una navigazione a
   * `/` senza parametri — la stessa cosa che fa il logotipo — e non un reset
   * di stato locale: così la cronologia del browser resta onesta e il tasto
   * indietro riporta alla ricerca appena lasciata invece che a una pagina che
   * non esiste più.
   */
  function nuovaRicerca() {
    window.location.href = "/";
  }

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

  // NIENTE swipe-to-close, niente Esc, niente X. Questa era una schermata che
  // si apriva SOPRA il sito, e quattro cose lo dicevano insieme: la X, lo
  // swipe verso il basso, Esc e la transizione che sale da sotto e ridiscende.
  // Da quando /scopri è la pagina d'atterraggio (sta su "/"), le prime tre non
  // avevano più un oggetto — si chiude per andare dove, se sei già entrato? —
  // e un gesto che non chiude niente è peggio di un gesto che non c'è.
  // Resta la quarta: la salita da sotto, che adesso è l'ingresso al sito.
  // Le vie d'uscita sono diventate esplicite e stanno nella barra in alto a
  // destra (Libreria, account): da una porta d'ingresso si va avanti, non
  // indietro. Il codice del gesto è stato tolto, non nascosto — insieme a
  // scripts/test-scopri-swipe.mjs, che non aveva più un soggetto.

  // Il tema NON si gestisce più qui. Era un esperimento sulla sola schermata
  // Scopri, quindi si accendeva al mount e si spegneva allo smonta; ora è il
  // tema di tutto il sito, lo applica lo script in <head> di BaseLayout prima
  // del primo paint e lo si cambia dal Profilo (src/lib/tema.js).

  // ----------------------------------------------------------------
  // Barra di ricerca — condivisa da stato idle e attivo
  // ----------------------------------------------------------------
  // Con un thread vivo la barra cambia mestiere, e deve dirlo: un campo che
  // affina e uno che cerca da capo hanno lo stesso aspetto ma non lo stesso
  // effetto, e l'utente non ha modo di indovinarlo.
  const affina = Boolean(lastSearchRef.current) && hasResults && source !== "favorites";

  // Nello stato idle la barra è l'ingresso PRINCIPALE della schermata, e deve
  // vincere a colpo d'occhio sulla griglia delle atmosfere: più alta, testo più
  // grande, un filetto che la stacca dal fondo. Nello stato attivo torna
  // compatta, perché lì è sticky e ogni pixel è rubato ai risultati.
  const barraGrande = !searchActive;
  const searchBar = (
    <div
      className={`flex items-center gap-2 rounded-pill bg-paper-sunk flex-1 min-w-0 max-w-xl transition-shadow focus-within:shadow-[0_0_0_2px_rgb(var(--ft-ink)/0.22)] ${
        barraGrande ? "h-14 px-5 border border-rule-soft" : "h-12 px-4"
      }`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px] text-ink-muted shrink-0" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submitFree()}
        onFocus={() => setCampoAttivo(true)}
        onBlur={() => setCampoAttivo(false)}
        placeholder={
          affina ? "Affina: più ruvido, anni 70…" : barraGrande ? ESEMPI_RICERCA[esempio] : "Qualcosa di specifico…"
        }
        aria-label={affina ? "Affina questa ricerca" : "Cerca musica"}
        className={`ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-ink placeholder:text-ink-muted ${
          barraGrande ? "text-[17px]" : ""
        }`}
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
          {affina ? "Affina" : "Cerca"}
        </button>
      )}
    </div>
  );

  /**
   * Barra in cima: marchio a sinistra, vie d'uscita a destra.
   *
   * Qui c'era una X flottante, e non c'è più. Questa era una schermata che si
   * apriva sopra il sito; da quando è la pagina d'atterraggio, "chiudi" non ha
   * un oggetto — si chiude per andare dove, se sei appena arrivato? Al suo
   * posto NON è arrivata un'icona casa, che sarebbe stata un anello: un
   * pulsante che punta alla pagina su cui sei già. Il ritorno alla home lo fa
   * il logotipo, che è un link a "/" ed è anche il modo di tornare allo stato
   * idle da una ricerca in corso.
   *
   * Quello che serviva a una porta d'ingresso non era un modo per tornare
   * indietro ma per andare avanti: Libreria e account, a destra. Due icone,
   * non una nav — lo schermo pieno senza chrome resta la cifra di questa
   * pagina, e la bottom nav qui non c'è (BaseLayout `immersive`).
   *
   * `AuthButton` si disegna da solo a seconda dello stato (niente se Supabase
   * non è configurato, "Accedi" da sloggati, avatar col menu da loggati), lo
   * stesso che fanno Header e SideNav.
   *
   * La barra è `sticky` (vedi `.ft-topbar` in global.css): occupa il suo
   * spazio, e per questo le spaziature `pl-11` che servivano a scansare la X
   * flottante sono sparite dal contenuto.
   */
  const topBar = (
    <div className="ft-topbar px-5 sm:px-6 lg:px-10">
      <a href="/" className="font-logo text-lg font-extrabold tracking-logo" aria-label="FUORITRACCIA">
        <span className="text-ink">FUORI</span>
        <span className="text-accent-text">TRACCIA</span>
      </a>

      <div className="ml-auto flex items-center gap-1.5">
        {/* SEZIONE 2. Sta qui e non sotto la barra di ricerca per due motivi:
            nella barra del marchio è presente sia nello stato idle sia in
            quello attivo, senza doverla duplicare in due rami; e non costa
            un pixel di spazio verticale, che su /scopri è la risorsa scarsa
            (vedi la convenzione sul respiro sotto la barra). */}
        {MOSTRA_CHAT_MUSICA && (
          <button
            type="button"
            onClick={apriChat}
            aria-label="Chiedi di musica"
            title="Chiedi di musica"
            className="tap h-9 w-9 sm:w-auto sm:px-3 gap-1.5 rounded-full text-ink-muted hover:text-ink flex items-center justify-center"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="w-[19px] h-[19px]" aria-hidden="true">
              <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.3-.6L3 21l1.8-5A8.3 8.3 0 0 1 4 11.5 8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5Z" />
              <path d="M9.6 9.4a2.4 2.4 0 1 1 3.3 2.2v1.3" />
              <path d="M12.9 16.1h.01" />
            </svg>
            {/* Da tablet in su lo spazio c'è, e un simbolo senza parola non
                dice a chi arriva per la prima volta cosa apre. Su telefono,
                accanto a logotipo e "Accedi", non ci sta: lì lo dice una riga
                alla prima visita (vedi `introPrimaVisita` nello stato idle). */}
            <span className="hidden sm:inline text-[13px]">Chiedi</span>
          </button>
        )}
        <a
          href="/libreria"
          aria-label="Libreria"
          title="Libreria"
          className="tap h-9 w-9 sm:w-auto sm:px-3 gap-1.5 rounded-full text-ink-muted hover:text-ink flex items-center justify-center"
        >
          {/* stesso glifo della voce "Libreria" in NavItems.astro */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="w-[19px] h-[19px]" aria-hidden="true">
            <path d="M5 4h4v16H5z" />
            <path d="M11 4h3v16h-3z" />
            <path d="m16.5 5 3.2.9-3.4 13-3.2-.9z" />
          </svg>
          <span className="hidden sm:inline text-[13px]">Libreria</span>
        </a>
        <AuthButton />
      </div>
    </div>
  );

  return (
    <div ref={stageRef} className="scopri-stage max-w-content mx-auto">
      {topBar}

      {/* Nessun `pt` qui: questo contenitore è condiviso con il loader, che
          occupa 100dvh meno la barra del marchio — ogni pixel di padding in
          cima diventa scroll in più proprio mentre il disco gira. Il respiro
          sotto la barra lo prende ciascun ramo per conto suo (vedi sotto),
          così la schermata dei risultati e quella idle respirano quanto il
          resto del sito (`pt-4 sm:pt-8`, come Home/Libreria/Profilo) senza
          far debordare il caricamento. */}
      <div className="px-5 sm:px-6 lg:px-10 pb-16">
        {searchActive ? (
          <>
            {/* Il contenitore resta montato anche durante il caricamento, ma
                svuotato: il loader deve occupare tutto lo schermo.
                Gated su `revealResults`, non su `!loading`: `VinylLoader`
                resta a schermo (col braccio che si solleva) per un attimo
                anche DOPO che `loading` è già `false` (vedi `VinylLoader`,
                `EXIT_MS`). Con `!loading` questa barra spuntava mentre il
                disco era ancora lì, a schermo intero, e lo schiacciava di
                scatto per farle posto. Aspettando `revealResults` — lo
                stesso segnale che rivela le card — il disco sparisce del
                tutto PRIMA che barra/chip/titolo compaiano: mai
                compresenza, quindi mai un ridimensionamento a metà. */}
            <div
              className={`scopri-stage-header -mx-5 sm:-mx-6 lg:-mx-10 px-5 sm:px-6 lg:px-10 ${mostraTestata ? "pt-4 sm:pt-8 pb-4" : ""}`}
            >
              {/* Il respiro segue il CONTENUTO (`mostraTestata`), non
                  `!loading`. Erano due segnali diversi: per tutti i 720ms in
                  cui la puntina si solleva `loading` è già false ma la barra
                  è ancora vuota, e quei 32px di padding comparivano sopra al
                  disco spingendolo in basso di scatto a fine caricamento.
                  Misurato: disco da top 52 a 84 nel frame in cui la ricerca
                  finiva. Ora padding e contenuto arrivano nello stesso frame. */}
              {mostraTestata && (
                /* Niente `flex-wrap` qui: su un telefono stretto la barra si
                   prende tutta la riga e il pulsante finirebbe a capo, cioè una
                   seconda riga fissa rubata ai risultati. La barra è `flex-1
                   min-w-0` e si stringe, il pulsante `shrink-0` e sotto `sm`
                   resta la sola icona — il testo torna dove c'è spazio. */
                <div className="ft-rise flex items-center gap-2">
                  {searchBar}
                  {/* Senza questo si resta dentro lo stesso thread per sempre:
                      la barra affina, e l'unico modo di ripartire puliti sarebbe
                      tornare all'atterraggio dal logotipo — che nessuno indovina. */}
                  {affina && (
                    <button
                      type="button"
                      onClick={nuovaRicerca}
                      disabled={loading}
                      title="Nuova ricerca"
                      aria-label="Nuova ricerca"
                      className="tap shrink-0 inline-flex items-center gap-1.5 rounded-pill bg-paper-sunk text-ink text-[13px] font-semibold h-9 px-3 sm:px-4 transition hover:bg-paper-deep disabled:opacity-50"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[17px] h-[17px] shrink-0" aria-hidden="true">
                        <path d="M3 12a9 9 0 1 0 3-6.7" />
                        <path d="M3 4v5h5" />
                      </svg>
                      <span className="hidden sm:inline">Nuova ricerca</span>
                    </button>
                  )}
                </div>
              )}

            </div>

            {/* SUBITO sotto la barra, prima ancora del titolo: sono la cosa
                che si tocca, e si cercano lì. Una riga sola — vincoli attivi
                (selezionati, si tolgono col tap), poi le proposte del modello,
                infine l'unica leva fissa — e fuori dalla zona fissa, che è
                tornata a contenere la sola barra. */}
            {revealResults && hasResults && source !== "favorites" && (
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
                {subfilters.map((sf) => (
                  <Chip
                    key={`sf-${sf.label}`}
                    disabled={loading}
                    onClick={() => toggleFilter(sf.label)}
                  >
                    {sf.label}
                  </Chip>
                ))}
                {!activeFilters.some((f) => f.toLowerCase() === LEVA_FISSA) && (
                  <Chip disabled={loading} onClick={() => toggleFilter(LEVA_FISSA)}>
                    {LEVA_FISSA}
                  </Chip>
                )}
              </ChipRow>
            )}

            {/* In modalità "dai tuoi salvati" le pill delle atmosfere fanno il
                lavoro dei sottofiltri: stesso posto, stesso ruolo. */}
            {revealResults && hasResults && source === "favorites" && (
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

            {/* Il tetto si vede ARRIVARE, non si scopre sbattendoci contro:
                la riga compare quando ne resta uno solo. */}
            {revealResults && hasResults && source !== "favorites" && (avvisoVincoli || rimastiVincoli <= 1) && (
              <p
                aria-live="polite"
                className={`text-[12px] mt-2 ${avvisoVincoli ? "text-accent-text" : "text-ink-muted"}`}
              >
                {avvisoVincoli ||
                  (rimastiVincoli === 1
                    ? "Ancora un affinamento, poi dovrai toglierne uno."
                    : `Massimo ${MAX_VINCOLI} affinamenti: togline uno per aggiungerne un altro.`)}
              </p>
            )}

            {/* Fuori dall'header sticky di proposito: `activeLabel` lo leggi una
                volta, e tenerlo fisso costava ~50px di schermo per
                un'informazione che dopo il primo secondo non serve più. Con lui
                scendono i chip: in alto resta inchiodata la sola barra.
                `revealResults`: `activeLabel` resta quello della ricerca
                PRECEDENTE finché i risultati nuovi non arrivano (si aggiorna
                insieme a `setResults`, non all'avvio) — senza questa guardia
                si vedrebbe il titolo vecchio sopra il disco della ricerca
                nuova. Non basta più `!loading`: `VinylLoader` resta a
                schermo (braccio che si solleva) un attimo anche dopo che
                `loading` è già `false` — aspettare `revealResults` (lo
                stesso segnale delle card) evita che il titolo compaia
                mentre il disco è ancora lì, a schermo intero. */}
            {activeLabel && revealResults && (
              <h1 className="ft-rise text-screen-title text-ink mt-5">{activeLabel}</h1>
            )}

            {/* Il toggle è spento da `MOSTRA_TOGGLE_SORGENTE`: "Dai tuoi salvati"
                si raggiunge da Libreria → "Scegli per me". */}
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

            {/* Resta montato anche un attimo dopo `loading`: ha la puntina da
                far uscire di scena (vedi VinylLoader). Se l'utente affina
                prima che finisca, `loading` torna true e il componente
                stesso rimette giù il braccio senza essere smontato —
                non c'è bisogno di una `key` qui: il montaggio/smontaggio
                naturale a inizio/fine ricerca è già il reset. */}
            {(loading || (hasResults && !revealResults)) && (
              // sfonda i px-5 del contenuto: da qui in giù non c'è nient'altro
              // sotto la barra del marchio, deve toccare i bordi come lei
              // (stesso trucco di .scopri-stage-header qui sopra)
              <div className="-mx-5 sm:-mx-6 lg:-mx-10">
                <VinylLoader
                  loading={loading}
                  onSettled={() => {
                    // Bug delle copertine vuote: il braccio ha finito di
                    // sollevarsi, ma le card non si rivelano finché anche
                    // il precaricamento (avviato quando gli album sono
                    // diventati noti, vedi `commitView`/`applyState`) non è
                    // a sua volta concluso — `precaricaCopertine` ha già il
                    // suo timeout di sicurezza e non si rifiuta mai (vedi il
                    // `.catch` lì), quindi questo `.then` non resta mai
                    // appeso. Il `.catch` qui è una seconda rete, non la
                    // prima: se un giorno smettesse di essere vero, le card
                    // devono comunque comparire invece di sparire per sempre.
                    coverPreloadRef.current.then(
                      () => setRevealResults(true),
                      () => setRevealResults(true)
                    );
                  }}
                />
              </div>
            )}

            {revealResults && hasResults && (
              // Lista impilata, non più griglia a tre colonne: le card sono
              // ora righe orizzontali (cover piccola + testo, vedi
              // ScopriResultCard), e una riga stretta dentro una colonna di
              // griglia sarebbe stata schiacciata. Una sotto l'altra a ogni
              // larghezza, come già succedeva solo su mobile.
              <div
                key={`res-${viewNonce}`}
                className="ft-rise mt-8 flex flex-col gap-3"
              >
                {results.map((album, i) => (
                  <ScopriResultCard key={`${album.artist}-${album.title}`} album={album} index={i} />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="pt-4 sm:pt-8">
            {/* Il titolo parla della BARRA, che è l'ingresso principale. Era
                "Scegli la tua atmosfera", cioè un invito alle card: il
                contrario della gerarchia voluta. Quella frase ora fa da
                separatore sopra la griglia. */}
            <h1 className="text-screen-title sm:text-screen-title-lg text-ink">
              Cosa ti va di ascoltare?
            </h1>
            {/* Un solo elemento per i due testi: stesse classi, stesso posto,
                quindi barra di ricerca e griglia delle atmosfere non si
                spostano di traverso quando il testo cambia — scendono solo
                delle righe in piu' che l'intro occupa alla prima visita. */}
            <p className="text-[15px] leading-relaxed text-ink-muted max-w-prose mt-1.5 mb-6">
              {introPrimaVisita
                ? "Qui non si cercano playlist, si cercano album interi, di quelli che si ascoltano dall'inizio alla fine. Ti aiutiamo solo a scegliere, sta a te poi immergerti."
                : "Raccontaci cosa cerchi o come ti senti, ti proponiamo tre album."}
            </p>
            {/* Solo su telefono e solo alla prima visita: lì le icone in alto
                non hanno etichetta (non c'è spazio), e chi arriva per la prima
                volta non sa cosa aprono. Da tablet in su l'etichetta c'è già. */}
            {introPrimaVisita && (
              <p className="sm:hidden text-[13px] leading-snug text-ink-muted -mt-3 mb-6">
                {MOSTRA_CHAT_MUSICA
                  ? "In alto a destra trovi la chat per le domande di musica e la tua libreria."
                  : "In alto a destra trovi la tua libreria."}
              </p>
            )}

            {searchBar}

            {/* Le atmosfere sono la via principale: vengono prima. `onSelect`
                fa partire la ricerca qui dentro invece di navigare — siamo già
                su /scopri, navigare farebbe cadere e risalire lo stage per una
                ricerca in-place. L'href resta per tastiera e "apri in nuova
                scheda", e runSearch aggiorna comunque l'URL a ?atmo=. */}
            {/* Due strade, e si deve vedere che sono due: prima si scrive,
                "oppure" si sceglie. */}
            <div className="mt-7 mb-3 flex items-center gap-3 text-[13px] text-ink-muted">
              <span>oppure scegli un'atmosfera</span>
              <span aria-hidden="true" className="flex-1 h-px bg-rule-soft" />
            </div>

            {/* Quattro in vista, le più adatte all'ora del telefono, e le
                altre quattro a un tocco: su un telefono otto card equivalenti
                chiedevano di confrontare invece di scegliere, e spingevano
                sotto la piega tutto il resto. Nessuna esce dal prodotto.
                Finché l'ordine non è calcolato (vedi `ordineAtmo`) ci sono
                quattro sagome della stessa altezza, invisibili. */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ordineAtmo
                ? [...ordineAtmo.inVista, ...(altreAperte ? ordineAtmo.altre : [])].map((a, i) => (
                    <div key={a.key} className={i >= 4 ? "ft-rise" : ""}>
                      <GenreTile
                        href={`/?atmo=${a.key}`}
                        onSelect={() => pickAtmo(a.key)}
                        label={a.label}
                        sublabel={a.gloss}
                        bgClass={a.bgClass}
                        evidenza={a.key === ordineAtmo.consigliata ? "per quest'ora" : ""}
                      />
                    </div>
                  ))
                : [0, 1, 2, 3].map((i) => <div key={i} aria-hidden="true" className="h-32" />)}
            </div>
            {ordineAtmo && (
              <button
                type="button"
                onClick={() => setAltreAperte((v) => !v)}
                aria-expanded={altreAperte}
                className="tap mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-secondary hover:text-ink"
              >
                {altreAperte ? "Meno atmosfere" : "Altre atmosfere"}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`w-4 h-4 transition-transform ${altreAperte ? "rotate-180" : ""}`} aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            )}

            {/* La puntina chiude la schermata: è la via di fuga per chi non
                vuole scegliere, non l'offerta principale. */}
            <a
              href={moodHref(SURPRISE_PROMPT)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                runSearch(SURPRISE_PROMPT, { label: "", intent: SURPRISE_PROMPT, vaga: true });
              }}
              /* Stessa carta tinta delle otto atmosfere (`.ft-carta-tinta`, che
                 pesca la tinta dalla classe `bg-genre-brick` stessa): la
                 striscia chiude quella griglia e deve essere della stessa
                 materia. Il nastro e l'etichetta restano quello che sono:
                 nastro e carta appiccicati sopra. */
              className="tap group relative block mt-6 overflow-hidden rounded bg-genre-brick ft-carta-tinta text-accent-ink"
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
                  Fai scegliere a FUORITRACCIA
                </span>
                <span className="block text-[13px] text-accent-ink/80 mt-2 max-w-[42ch]">
                  Un disco eclettico, fuori dagli schemi, che difficilmente avresti cercato da solo.
                </span>
              </span>
            </a>
          </div>
        )}
      </div>

      {/* Overlay a `z-[50]`, cioè SOTTO l'overlay di dettaglio (`z-[60]`):
          un tap su una mini-card dentro la chat apre la scheda del disco
          sopra la chat, non dietro. */}
      {MOSTRA_CHAT_MUSICA && <MusicChat open={chatAperta} onClose={chiudiChat} />}
    </div>
  );
}
