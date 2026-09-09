/**
 * Cache client delle copertine risolte.
 *
 * Perché serve: `AlbumCover` chiede la copertina a `/.netlify/functions/cover`
 * dopo ogni mount. Le View Transitions di Astro smontano e rimontano le isole a
 * ogni cambio pagina, quindi tornando in Home partivano di nuovo decine di
 * richieste e tutte le card ripassavano dallo skeleton — la Home sembrava
 * ricaricarsi da capo.
 *
 * Perché una mappa a livello di modulo basta: lo swap di Astro è client-side,
 * il contesto JS NON viene ricaricato. Un modulo caricato una volta resta vivo
 * per tutta la navigazione, quindi questa mappa sopravvive ai cambi pagina.
 * `sessionStorage` la fa sopravvivere anche a un reload vero.
 *
 * Si memorizzano anche i "non trovata" (`null`): senza, ogni ritorno in Home
 * riproverebbe le copertine che già sappiamo non esistere.
 */

const PREFIX = "ftcover:";

/** Mappa viva per la navigazione corrente. Chiave → url | null. */
const memoria = new Map();

/** Normalizzazione blanda: basta a non moltiplicare le voci per maiuscole. */
export function coverKey(artist, title) {
  return `${String(artist || "").trim().toLowerCase()}|${String(title || "")
    .trim()
    .toLowerCase()}`;
}

/**
 * @returns {{ url: string|null } | undefined} — `undefined` = mai cercata,
 * `{ url: null }` = cercata e non esiste. Sono due cose diverse: la seconda
 * evita di richiedere ogni volta una copertina che sappiamo mancare.
 */
export function readCover(artist, title) {
  const k = coverKey(artist, title);
  if (memoria.has(k)) return { url: memoria.get(k) };
  try {
    const raw = window.sessionStorage.getItem(PREFIX + k);
    if (raw === null) return undefined;
    const url = raw === "" ? null : raw;
    memoria.set(k, url); // ripopola la mappa dopo un reload
    return { url };
  } catch {
    return undefined; // sessionStorage non disponibile: si resta in memoria
  }
}

export function writeCover(artist, title, url) {
  const k = coverKey(artist, title);
  memoria.set(k, url || null);
  try {
    window.sessionStorage.setItem(PREFIX + k, url || "");
  } catch {
    /* quota piena o storage bloccato: la mappa in memoria basta */
  }
}
