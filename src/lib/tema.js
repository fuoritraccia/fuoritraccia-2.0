/**
 * Tema del sito: scuro (default) o chiaro.
 *
 * È un modulo `lib/` e non `data/` perché ha side-effect veri: scrive un
 * attributo su <html> e legge/scrive le preferenze.
 *
 * STORIA, perché spiega la forma. Era `temaScopri.js` e valeva per una
 * schermata sola, quando il tema scuro era un esperimento su Scopri e il resto
 * del sito restava carta. Da quando la palette passa dalle variabili CSS
 * (`:root` in global.css + `tailwind.config.cjs`), lo scuro vale per tutto: da
 * qui il nome, e il fatto che l'attributo non venga più tolto cambiando pagina.
 *
 * DUE FONTI, in quest'ordine:
 *   1. `?tema=scuro|chiaro` nell'URL — override della sola SESSIONE. Nato per
 *      la pagina di confronto (poi cancellata: il confronto è stato fatto, e
 *      il tema ora si cambia dal Profilo), resta perché è il modo più rapido
 *      di aprire il sito nell'altro tema senza toccare le proprie preferenze;
 *   2. `settings.tema` — la scelta fatta nel Profilo, in `localStorage`;
 *   e in mancanza di entrambe, il default di `data/features.js`.
 *
 * ATTENZIONE: la stessa decisione è scritta una seconda volta nello script
 * inline in <head> di BaseLayout, che la applica PRIMA del primo paint (senza,
 * il sito comparirebbe chiaro per un istante e poi diventerebbe scuro). Quello
 * script non può importare niente: se cambi l'ordine delle fonti o il default
 * qui, cambialo anche là.
 */

import { TEMA_SCURO } from "../data/features";
import { getSettings, saveSettings } from "./settings";

const ATTR = "data-ft-tema";
const CHIAVE_SESSIONE = "fuoritraccia_tema";

/** Il tema di chi non ha mai scelto niente. */
export const TEMA_DEFAULT = TEMA_SCURO ? "scuro" : "chiaro";

function valido(t) {
  return t === "scuro" || t === "chiaro";
}

function applica(tema) {
  try {
    document.documentElement.setAttribute(ATTR, tema);
    // La barra del browser su mobile segue il fondo della pagina: senza, resta
    // color carta sopra un sito scuro (o viceversa).
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", tema === "scuro" ? "#17120e" : "#efe4cf");
  } catch {
    /* noop */
  }
}

/** Il tema attivo adesso, letto da <html>. */
export function temaCorrente() {
  try {
    const t = document.documentElement.getAttribute(ATTR);
    return valido(t) ? t : TEMA_DEFAULT;
  } catch {
    return TEMA_DEFAULT;
  }
}

/** La preferenza salvata, o `null` se non è mai stata espressa. */
export function temaSalvato() {
  try {
    const t = getSettings().tema;
    return valido(t) ? t : null;
  } catch {
    return null;
  }
}

/**
 * Scrive la preferenza (la chiama il Profilo) e la applica subito.
 * `null` = "torna al default".
 */
export function salvaTema(tema) {
  const valore = valido(tema) ? tema : null;
  try {
    saveSettings({ tema: valore });
  } catch {
    /* localStorage bloccato: resta applicato per questa pagina */
  }
  // Una scelta esplicita batte l'override di sessione: se restasse lì, dal
  // Profilo si cambierebbe il tema e non cambierebbe niente, senza che niente
  // lo spieghi.
  try {
    window.sessionStorage.removeItem(CHIAVE_SESSIONE);
  } catch {
    /* noop */
  }
  applica(valore || TEMA_DEFAULT);
  return valore;
}
