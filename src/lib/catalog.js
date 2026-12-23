import { supabase, isSupabaseConfigured } from "./supabase";

/**
 * Catalogo condiviso: ricerca per mood senza IA (funzione SQL `discover_albums`, migrazione 0016).
 *
 * depth: 0 Essenziali · 1 Oltre i classici · 2 Chicche · 3 Sotterranei
 * seed:  null = a parità di affinità i più ascoltati prima; un numero = ordine mescolato
 *        (lo stesso numero dà sempre lo stesso ordine, quindi "carica altri" è coerente).
 */
export const DEPTHS = [
  { id: 0, label: "Essenziali", hint: "I dischi più ascoltati che trasmettono questo mood: il punto di partenza." },
  { id: 1, label: "Oltre i classici", hint: "Esclude il 10% più famoso: ancora noti, ma non i soliti." },
  { id: 2, label: "Chicche", hint: "Dischi meno in vista, con il mood ben marcato." },
  { id: 3, label: "Sotterranei", hint: "Il fondo del catalogo: pochi ascoltatori, molte scoperte." },
];

export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/** Etichetta di fama per la card, dal percentile (0-100). */
export function fameLabel(popPct) {
  if (popPct == null) return "";
  if (popPct >= 90) return "Essenziale";
  if (popPct >= 60) return "Noto";
  if (popPct >= 35) return "Chicca";
  return "Sotterraneo";
}

export async function discoverAlbums({
  moods = [], families = [], match = "all", depth = 0, seed = null,
  decade = null, minScore = 50, limit = 24, offset = 0, excludeSaved = false,
} = {}) {
  if (!isSupabaseConfigured) throw new Error("Il catalogo non è disponibile su questa installazione.");
  const { data, error } = await supabase.rpc("discover_albums", {
    p_moods: moods.length ? moods : null,
    p_families: families.length ? families : null,
    p_match: match,
    p_min_score: minScore,
    p_depth: depth,
    p_seed: seed,
    p_year_from: decade ? decade : null,
    p_year_to: decade ? decade + 9 : null,
    p_limit: limit,
    p_offset: offset,
    p_exclude_saved: excludeSaved,
  });
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.album_id,
    title: r.title,
    artist: r.artist,
    year: r.year ? String(r.year) : "",
    coverUrl: r.cover_url || "",
    score: r.mood_score,
    popPct: r.pop_pct,
  }));
}

/**
 * Ricerca per testo nel catalogo (migrazione 0017): le parole scritte devono comparire
 * tutte in artista + titolo, in qualunque ordine, senza badare a maiuscole e accenti.
 */
export async function searchCatalogText(q, limit = 12) {
  if (!isSupabaseConfigured) throw new Error("Il catalogo non è disponibile su questa installazione.");
  const { data, error } = await supabase.rpc("search_catalog_text", { p_q: q, p_limit: limit });
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.album_id,
    title: r.title,
    artist: r.artist,
    year: r.year ? String(r.year) : "",
    thumb: r.cover_url || "",
  }));
}
