// Normalizzazione di artista/titolo: COPIA IDENTICA di normalize() in api/cover.js
// e della funzione SQL public.norm_text() (parità verificata su 52 casi).
// Serve per riconoscere lo stesso album scritto in modi diversi
// ("Rumours (Deluxe Edition)" = "Rumours"). Se cambi una delle tre, cambia le altre.
const EDITION_NOISE =
  /\b(remaster(ed)?|deluxe( edition)?|expanded( edition)?|anniversary( edition)?|super deluxe|special edition|collector'?s edition|bonus track version|bonus tracks?|mono version|stereo version|mono|stereo|the remasters|reissue|explicit|clean|single|e\.?p\.?)\b/g;

export function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accenti
    .replace(/\s*[\(\[][^)\]]*[\)\]]/g, " ") // (…) […]
    .replace(/\s+-\s+(single|ep|e\.p\.)\b.*$/i, " ") // "- Single", "- EP"
    .replace(EDITION_NOISE, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+/, "") // articolo iniziale
    .trim();
}

/** Chiave stabile di un album, uguale lato client e lato database. */
export function normKey(artist, title) {
  return normalize(artist) + "|" + normalize(title);
}
