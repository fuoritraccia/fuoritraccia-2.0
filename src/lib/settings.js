import { STREAMING_LABELS } from "../data/streaming";

const STORAGE_KEY = "fuoritraccia_settings";

// Solo l'italiano ha contenuti reali per ora. Le altre lingue sono già
// selezionabili nell'interfaccia ma restano disabilitate finché non
// implementiamo davvero i18n sui contenuti.
export const LANGUAGES = [
  { code: "it", label: "Italiano", available: true },
  { code: "en", label: "English", available: false },
  { code: "es", label: "Español", available: false },
];

// Le piattaforme stanno in `data/streaming.js`, insieme ai loro link: una
// lista sola per i bottoni delle preferenze e per i link "Apri su". Qui
// serve solo a validare quello che si legge da localStorage.
export { STREAMING_LABELS as STREAMING_PLATFORMS } from "../data/streaming";

// `streaming: null` = nessuna preferenza esplicita. Non è la stessa cosa di
// "Spotify": chi non ha scelto niente vede le scorciatoie che gli servono,
// chi ha scelto un'altra piattaforma no. Vedi `spotifyPreferito()` in
// AlbumDetailOverlay.
const DEFAULTS = { lang: "it", streaming: null };

function pulisciLang(valore) {
  return LANGUAGES.some((l) => l.code === valore) ? valore : DEFAULTS.lang;
}

function pulisciStreaming(valore) {
  return STREAMING_LABELS.includes(valore) ? valore : null;
}

export function getSettings() {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) || {};
    const clean = {
      lang: pulisciLang(parsed.lang),
      streaming: pulisciStreaming(parsed.streaming),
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
 * `streaming: null` è una scelta legittima ("togli la preferenza") e con un
 * `||` sarebbe indistinguibile da "non l'ho passato".
 */
export function saveSettings(partial) {
  const p = partial || {};
  const corrente = getSettings();
  const next = {
    lang: "lang" in p ? pulisciLang(p.lang) : corrente.lang,
    streaming: "streaming" in p ? pulisciStreaming(p.streaming) : corrente.streaming,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
