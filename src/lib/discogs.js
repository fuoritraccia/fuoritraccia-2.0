import { normalizeFormat } from "./collection";

const ENDPOINT = "/.netlify/functions/discogs";

async function call(payload) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Errore Discogs");
    err.status = res.status;
    throw err;
  }
  return data;
}

/** @returns {Promise<Array>} risultati normalizzati della ricerca release */
export async function searchDiscogs(q) {
  const { results } = await call({ action: "search", q });
  return Array.isArray(results) ? results : [];
}

/**
 * Ricerca a livello album ("master" Discogs) — un risultato per disco, non per
 * edizione. Per aggiungere ai Preferiti dalla Libreria.
 * @returns {Promise<Array<{id,artist,title,year,genre,thumb}>>}
 */
export async function searchAlbums(q) {
  const { results } = await call({ action: "master-search", q });
  return Array.isArray(results) ? results : [];
}

/** @returns {Promise<object>} dettaglio release normalizzato (con anno originale dal master) */
export async function getDiscogsRelease(id) {
  const { release } = await call({ action: "release", id });
  return release;
}

/** "Artista - Titolo" -> { artist, title } (best effort) */
export function splitArtistTitle(s) {
  const str = String(s || "").trim();
  const i = str.indexOf(" - ");
  if (i === -1) return { artist: "", title: str };
  return { artist: str.slice(0, i).trim(), title: str.slice(i + 3).trim() };
}

/** Mappa un release Discogs normalizzato sui campi del form collezione. */
export function releaseToForm(r) {
  if (!r) return {};
  return {
    title: r.title || "",
    artist: r.artist || "",
    original_year: r.originalYear ? String(r.originalYear) : "",
    edition_year: r.editionYear ? String(r.editionYear) : "",
    edition_desc: r.editionDesc || "",
    format: normalizeFormat(r.formatRaw) || "",
    genre: r.genre || "",
    label: r.label || "",
    catalog_number: r.catno || "",
    country: r.country || "",
    cover_url: r.cover || "",
    discogs_release_id: r.id || null,
    discogs_url: r.discogsUrl || "",
  };
}
