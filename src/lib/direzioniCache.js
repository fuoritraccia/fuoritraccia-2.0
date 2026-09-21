/**
 * Cache delle "direzioni musicali" (fase 1 di `/scopri`) che sopravvive ai
 * ricaricamenti veri, non solo ai cambi pagina.
 *
 * Perché serve: la fase 1 è un round trip COMPLETO — funzione serverless +
 * Gemini, 1,5-2,5s — e sta **prima** della ricerca vera, quindi il suo costo
 * si somma tutto al tempo che l'utente aspetta. Viveva in una `Map` a livello
 * di modulo: sopravvive alle view transition (il contesto JS non si ricarica)
 * ma non a un reload. E su `/scopri` i reload veri capitano eccome — "Nuova
 * ricerca" fa `window.location.href = "/"`, e ogni arrivo da fuori è un
 * caricamento nuovo. Risultato: quasi ogni ricerca pagava la fase 1 per
 * intero, anche sulla stessa atmosfera toccata dieci minuti prima.
 *
 * **Si persistono solo le otto atmosfere** (`atmo:<key>`), non le ricerche
 * digitate. Non è pigrizia: le atmosfere sono otto e si ripetono, una frase
 * scritta a mano quasi mai è identica due volte, e così lo spazio occupato è
 * limitato **per costruzione** (otto voci minuscole) invece che da una potatura
 * da scrivere e da mantenere. Le ricerche digitate restano in memoria per la
 * navigazione corrente, esattamente come prima.
 *
 * La varietà non ne soffre, ed è il punto da non fraintendere: la casualità
 * non sta nel *chiedere* sei direzioni ogni volta, sta in **quali tre** si
 * pescano (`pescaTre`), che è una scelta fatta nel client a ogni ricerca. Una
 * cache calda dà risultati diversi a ogni tap esattamente come prima — solo
 * senza pagare il round trip.
 */

const PREFIX = "ftdir:";

/** Cambiarla invalida tutto il salvato: serve se cambia `DIRECTIONS_SYSTEM`. */
const VERSIONE = 1;

/** Le direzioni di un'atmosfera non invecchiano in fretta, ma non per sempre. */
const TTL_GIORNI = 30;

/** Mappa viva per la navigazione corrente (anche per le chiavi non persistite). */
const memoria = new Map();

/** Solo le atmosfere finiscono su disco — vedi il commento in cima. */
function persistibile(chiave) {
  return String(chiave || "").startsWith("atmo:");
}

/** @returns {string[] | undefined} — `undefined` = mai chiesta (o scaduta). */
export function leggiDirezioni(chiave) {
  if (memoria.has(chiave)) return memoria.get(chiave);
  if (!persistibile(chiave)) return undefined;
  try {
    const raw = window.localStorage.getItem(PREFIX + chiave);
    if (!raw) return undefined;
    const v = JSON.parse(raw);
    if (!v || v.v !== VERSIONE || !Array.isArray(v.d) || !v.d.length) return undefined;
    if (Date.now() - v.t > TTL_GIORNI * 24 * 60 * 60 * 1000) return undefined;
    memoria.set(chiave, v.d); // ripopola la mappa dopo un reload
    return v.d;
  } catch {
    return undefined; // storage non disponibile: si resta in memoria
  }
}

export function scriviDirezioni(chiave, direzioni) {
  if (!Array.isArray(direzioni) || !direzioni.length) return;
  memoria.set(chiave, direzioni);
  if (!persistibile(chiave)) return;
  try {
    window.localStorage.setItem(
      PREFIX + chiave,
      JSON.stringify({ v: VERSIONE, t: Date.now(), d: direzioni })
    );
  } catch {
    /* quota piena o storage bloccato: la mappa in memoria basta */
  }
}
