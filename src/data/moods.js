// Pool ampio di "mood" specifici e situazionali. Ogni voce fa sia da etichetta
// della card sia da testo inviato alla stessa pipeline IA della ricerca libera.
export const MOOD_POOL = [
  "Sabato notte in un seminterrato",
  "Pioggia contro il finestrino in autostrada",
  "Domenica mattina, caffè lento",
  "Camminare in città alle tre di notte",
  "L'ultimo giorno d'estate",
  "Concentrarsi senza distrazioni",
  "Cucinare per qualcuno che conta",
  "Nostalgia di un posto mai visto",
  "Rabbia da scaricare in palestra",
  "Tramonto dal finestrino del treno",
  "Malinconia di novembre",
  "La festa che sta per finire",
  "Riprendersi da una brutta notizia",
  "Prima uscita, un po' nervosi",
  "Guidare di notte senza meta",
  "Innamoramento improvviso",
  "Solitudine che fa bene",
  "Spinta per iniziare la giornata",
  "Dopo mezzanotte, luci basse",
  "Ballare da soli in cucina",
  "Finestre aperte, aria di primavera",
  "La fine di una storia",
  "Sotto le cuffie, mondo escluso",
  "Estate anni Settanta in spiaggia",
  "Città sotto la neve",
  "Adrenalina prima di qualcosa di importante",
  "Lasciarsi la giornata alle spalle",
  "Viaggio a occhi chiusi",
  "Un bar jazz alle undici di sera",
  "Correre all'alba",
  "Pomeriggio di studio in biblioteca",
  "Euforia dopo un concerto",
];

// PRNG deterministico (mulberry32): stesso seed -> stessa sequenza.
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED_KEY = "fuoritraccia_pool_seed";

/**
 * Seed stabile per la sessione corrente del browser, nuovo alla sessione
 * successiva. Solo lato client (usa sessionStorage).
 */
export function getSessionSeed() {
  try {
    const stored = parseInt(sessionStorage.getItem(SEED_KEY) || "", 10);
    if (stored && !Number.isNaN(stored)) return stored;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 || 1;
    sessionStorage.setItem(SEED_KEY, String(seed));
    return seed;
  } catch {
    return Math.floor(Math.random() * 1e9) || 1;
  }
}

function shuffleWithSeed(arr, seed) {
  const a = [...arr];
  const rand = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** n mood dal pool, stabili per la sessione, diversi dalla sessione precedente. */
export function pickSessionMoods(n = 6) {
  return shuffleWithSeed(MOOD_POOL, getSessionSeed()).slice(0, n);
}
