import { mulberry32 } from "./rotation";
import { FEATURED_POOL } from "./featured-pool";

/**
 * Pool curato per la vetrina "In evidenza adesso" della home.
 * L'elenco vero e proprio vive in ./featured-pool.js — qui c'è solo la logica
 * di selezione contestuale (fascia oraria, stagione, meteo).
 */
export const FEATURED = FEATURED_POOL;

// --- Contesto (ora / giorno / stagione) ---

const GIORNI = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

export function getContext(now = new Date()) {
  const h = now.getHours();
  const dow = now.getDay();
  const m = now.getMonth();

  const slot = h < 6 ? "notte" : h < 12 ? "mattina" : h < 18 ? "pomeriggio" : h < 23 ? "sera" : "notte";
  const weekend = dow === 0 || dow === 6 || (dow === 5 && h >= 18);
  const season =
    [11, 0, 1].includes(m) ? "inverno" :
    [2, 3, 4].includes(m) ? "primavera" :
    [5, 6, 7].includes(m) ? "estate" : "autunno";

  let label = slot === "notte" ? "Notte fonda" : `${GIORNI[dow]} ${slot}`;
  let hint;
  if (slot === "mattina") hint = "per iniziare piano";
  else if (slot === "pomeriggio") hint = "colonna sonora del pomeriggio";
  else if (slot === "sera") hint = weekend ? "qualcosa che accende la serata" : "per scaricare la giornata";
  else hint = "roba per le ore piccole";

  return { slot, weekend, season, label, hint };
}

const SLOT_RULES = {
  mattina: { emax: 3, prefer: ["mattutino", "luminoso", "caldo", "acustico", "solare", "intimo"], avoid: ["acceso", "festa", "notturno", "caotico"] },
  pomeriggio: { emax: 4, prefer: ["luminoso", "groove", "solare", "cerebrale"], avoid: [] },
  sera: { emax: 4, prefer: ["caldo", "groove", "malinconico", "notturno"], avoid: ["mattutino"] },
  notte: { emax: 4, prefer: ["notturno", "ipnotico", "cerebrale", "elettronico", "intimo", "freddo", "espansivo"], avoid: ["solare", "estivo", "mattutino"] },
};

const SEASON_TAGS = {
  inverno: ["invernale", "caldo", "malinconico", "intimo"],
  primavera: ["primavera", "luminoso", "acustico", "solare"],
  estate: ["estivo", "solare", "groove", "luminoso"],
  autunno: ["autunno", "malinconico", "caldo", "cerebrale"],
};

// Il meteo (da netlify/functions/weather.js) affina la selezione: peso moderato,
// non stravolge slot + stagione.
const WEATHER_TAGS = {
  pioggia: ["malinconico", "intimo", "notturno", "cerebrale", "ipnotico"],
  "sole-caldo": ["solare", "groove", "estivo", "festa", "luminoso"],
  sole: ["luminoso", "solare", "acustico", "mattutino"],
  afoso: ["ipnotico", "notturno", "groove", "estivo"],
  freddo: ["caldo", "intimo", "invernale", "malinconico"],
  neve: ["intimo", "freddo", "invernale", "espansivo", "malinconico"],
  nuvoloso: ["malinconico", "cerebrale", "freddo", "autunno"],
  "notte-serena": ["notturno", "ipnotico", "espansivo", "cerebrale"],
};

const overlap = (a, b) => a.reduce((n, t) => n + (b.includes(t) ? 1 : 0), 0);

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- memoria "mostrati di recente" (solo client, per non ripetersi) ---
const RECENT_KEY = "fuoritraccia_featured_recent";
const RECENT_CAP = 24;

const albumId = (a) => `${a.artist}::${a.title}`;

function readRecent() {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function pushRecent(picks) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const prev = raw ? JSON.parse(raw) : [];
    const ids = picks.map(albumId);
    const merged = [...ids, ...(Array.isArray(prev) ? prev.filter((x) => !ids.includes(x)) : [])].slice(0, RECENT_CAP);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(merged));
  } catch {
    /* localStorage non disponibile: la memoria semplicemente non persiste */
  }
}

/**
 * n album per la vetrina, coerenti col contesto (fascia oraria + stagione +
 * eventuale meteo), che ruotano per data e non si ripetono per parecchi accessi.
 */
export function pickFeatured(ctx, n = 3, salt = 0, weather = null) {
  const slot = SLOT_RULES[ctx.slot] || SLOT_RULES.pomeriggio;
  const prefer = [...slot.prefer];
  if (ctx.weekend && (ctx.slot === "sera" || ctx.slot === "notte")) prefer.push("festa", "acceso", "groove");
  const seasonTags = SEASON_TAGS[ctx.season] || [];
  const weatherTags = (weather && WEATHER_TAGS[weather.tag]) || [];

  const recent = readRecent();

  const scored = FEATURED.map((a) => {
    let s =
      2 * overlap(a.tags, prefer) +
      overlap(a.tags, seasonTags) +
      1.5 * overlap(a.tags, weatherTags);
    if (a.energy > slot.emax) s -= 3;
    s -= 2 * overlap(a.tags, slot.avoid);
    if (recent.has(albumId(a))) s -= 5; // forte deprioritizzazione dei recenti
    return { a, s };
  });

  const today = new Date().toISOString().slice(0, 10);
  const rand = mulberry32(hashSeed(`${today}|${ctx.slot}|${weather ? weather.tag : ""}|${salt}`));
  scored.sort((x, y) => y.s - x.s || rand() - 0.5);

  // finestra ampia sui candidati migliori, poi mescola: molta più varietà
  const windowN = Math.max(24, n * 8);
  const pool = scored.slice(0, windowN).map((x) => x.a);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picks = pool.slice(0, n);
  pushRecent(picks);
  return picks;
}
