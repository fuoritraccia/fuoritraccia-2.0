const STORAGE_KEY = "fuoritraccia_settings";

// ATTENZIONE, è la trappola di questo file: `saveSettings` RICOSTRUISCE
// l'oggetto da zero, chiave per chiave. Una preferenza nuova che non venga
// aggiunta in tutti e tre i punti (DEFAULTS, il sanificatore in getSettings,
// la ricostruzione in saveSettings) viene scartata in silenzio — si scrive, si
// rilegge, e non c'è più. È il motivo per cui `streaming` sembrava non
// funzionare. `tema` è stata aggiunta in tutti e tre.

// Solo l'italiano ha contenuti reali. Non è più selezionabile da nessuna parte
// (la sezione lingua è uscita dal Profilo): resta qui perché `lang` continua a
// essere sanificata e persistita, così i valori già salvati restano validi e
// l'impianto c'è se un giorno arriverà l'i18n vero.
export const LANGUAGES = [
  { code: "it", label: "Italiano", available: true },
  { code: "en", label: "English", available: false },
  { code: "es", label: "Español", available: false },
];

// La "piattaforma di streaming preferita" è stata TOLTA, non nascosta. Faceva
// una cosa sola: mostrare un pulsante d'ascolto su cinque e togliere gli altri
// quattro. Ha senso per chi ascolta sempre nello stesso posto, ed è una perdita
// secca per chiunque altro — capita spesso che un disco si trovi solo su
// YouTube. Una chiave `streaming` rimasta in localStorage viene ignorata:
// `getSettings` ricostruisce l'oggetto da zero.
// `tema: null` = "non ho scelto", che NON è la stessa cosa di "chiaro": chi non
// sceglie prende il default di data/features.js (oggi scuro), e se un domani
// quel default cambia lo segue. Chi sceglie resta dov'è messo.
const DEFAULTS = { lang: "it", tema: null };

function pulisciLang(valore) {
  return LANGUAGES.some((l) => l.code === valore) ? valore : DEFAULTS.lang;
}

/** Tema del sito: scuro o chiaro. Vedi src/lib/tema.js. */
function pulisciTema(valore) {
  return valore === "scuro" || valore === "chiaro" ? valore : null;
}

export function getSettings() {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) || {};
    const clean = {
      lang: pulisciLang(parsed.lang),
      tema: pulisciTema(parsed.tema),
    };
    // Migrazione una tantum: rimuove le vecchie chiavi tema/colore, feature superate.
    if ("theme" in parsed || "accent" in parsed) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
    return clean;
  } catch {
    return { ...DEFAULTS };
  }
}

/**
 * Salva una modifica parziale. Le chiavi assenti da `partial` restano come
 * sono: si controlla la PRESENZA della chiave, non il suo valore, perché
 * `tema: null` è una scelta legittima ("torna al default") e con un `||`
 * sarebbe indistinguibile da "non l'ho passato".
 */
export function saveSettings(partial) {
  const p = partial || {};
  const corrente = getSettings();
  const next = {
    lang: "lang" in p ? pulisciLang(p.lang) : corrente.lang,
    tema: "tema" in p ? pulisciTema(p.tema) : corrente.tema,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
