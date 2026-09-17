/**
 * Cache client dei link di ascolto risolti da `/api/links`.
 *
 * Gemella di `coverCache.js`, e per lo stesso motivo: la scheda di dettaglio
 * si apre e si chiude di continuo, le View Transitions di Astro smontano e
 * rimontano le isole a ogni cambio pagina, e senza una memoria a livello di
 * MODULO ogni riapertura rifarebbe la richiesta. Un modulo caricato una volta
 * resta vivo per tutta la navigazione, quindi questa mappa sopravvive ai
 * cambi pagina; `sessionStorage` la fa sopravvivere anche a un reload vero.
 *
 * Attenzione: questa e' la SECONDA cache, non quella che conta. Quella vera e'
 * la tabella `album_links` lato server, che vale per tutti gli utenti e per
 * sempre — ed e' lei a proteggere la quota YouTube. Questa evita solo di
 * ripetere la stessa richiesta alla nostra funzione dentro una sessione.
 */

const PREFIX = "ftlinks:";

/** Mappa viva per la navigazione corrente. Chiave → array di link. */
const memoria = new Map();

/** Stessa normalizzazione blanda di `coverCache.coverKey`. */
export function linksKey(artist, title) {
  return `${String(artist || "").trim().toLowerCase()}|${String(title || "")
    .trim()
    .toLowerCase()}`;
}

/**
 * @returns {Array<{id:string,url:string}> | undefined} — `undefined` = mai
 * chiesti. Un array vuoto e' una risposta legittima ("nessuna piattaforma ha
 * un match"), diversa da "non lo so ancora".
 */
export function readLinks(artist, title) {
  const k = linksKey(artist, title);
  if (memoria.has(k)) return memoria.get(k);
  try {
    const raw = window.sessionStorage.getItem(PREFIX + k);
    if (raw === null) return undefined;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return undefined;
    memoria.set(k, parsed); // ripopola la mappa dopo un reload
    return parsed;
  } catch {
    return undefined; // sessionStorage non disponibile: si resta in memoria
  }
}

export function writeLinks(artist, title, links) {
  const k = linksKey(artist, title);
  const valore = Array.isArray(links) ? links : [];
  memoria.set(k, valore);
  try {
    window.sessionStorage.setItem(PREFIX + k, JSON.stringify(valore));
  } catch {
    /* quota piena o storage bloccato: la mappa in memoria basta */
  }
}

/**
 * Chiede i link a `/api/links` e li memorizza.
 *
 * `/api/links` diretto, non `/.netlify/functions/links`: questa funzione non ha
 * il gemello Netlify (vedi CLAUDE.md, "Deploy — Vercel"), quindi non c'e'
 * niente che il rewrite debba girare — e' lo stesso percorso di `api/spotify/*`.
 *
 * In caso di errore NON si memorizza niente: con `npm run dev` le funzioni non
 * rispondono (404) e una risposta vuota messa in cache resterebbe li' per tutta
 * la sessione, nascondendo i pulsanti anche dopo. Chi chiama gestisce il
 * fallimento mostrando le sole piattaforme che non hanno bisogno di
 * risoluzione (oggi Amazon Music).
 */
export async function fetchAlbumLinks(artist, title, { signal } = {}) {
  if (!artist || !title) return [];

  const gia = readLinks(artist, title);
  if (gia !== undefined) return gia;

  const url = `/api/links?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`links: HTTP ${res.status}`);

  const data = await res.json();
  const links = Array.isArray(data && data.links) ? data.links : [];
  writeLinks(artist, title, links);
  return links;
}
