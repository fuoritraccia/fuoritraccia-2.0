import { supabase, isSupabaseConfigured } from "./supabase";
import { getAuthState, subscribeAuth } from "./auth";
import { normKey } from "./normalize";

/**
 * LIBRERIA PERSONALE — modello "un album, tante copie" (migrazioni 0010-0012).
 *
 *   user_albums          un album nella libreria dell'utente (può non avere copie = "salvato")
 *   user_album_formats   le copie: formato + stato + dettagli dell'edizione
 *
 * Stesso schema di library.js e auth.js: stato a livello di MODULO + subscribe,
 * così tutte le isole leggono la stessa libreria e si aggiornano insieme.
 */

// --- Costanti ----------------------------------------------------------

export const FORMATS = [
  { id: "vinile", label: "Vinile", short: "Vinile" },
  { id: "cd", label: "CD", short: "CD" },
  { id: "digitale", label: "MP3 / digitale", short: "MP3" },
  { id: "cassetta", label: "Cassetta", short: "Cassetta" },
  { id: "altro", label: "Altro", short: "Altro" },
];
/** I tre formati con il pulsante rapido sulla card. */
export const CHIP_FORMATS = FORMATS.slice(0, 3);

export const STATUSES = [
  { id: "posseduto", label: "Ce l'ho" },
  { id: "desiderato", label: "Lo voglio" },
  { id: "da_vendere", label: "Da vendere" },
];
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || "";
export const formatLabel = (id) => FORMATS.find((f) => f.id === id)?.label || id;

export const CONDITIONS = [
  { id: "M", label: "M — Mint" },
  { id: "NM", label: "NM — Near Mint" },
  { id: "VG+", label: "VG+ — Very Good Plus" },
  { id: "VG", label: "VG — Very Good" },
  { id: "G+", label: "G+ — Good Plus" },
  { id: "G", label: "G — Good" },
  { id: "F", label: "F — Fair" },
  { id: "P", label: "P — Poor" },
];
export const CURRENCIES = ["EUR", "USD", "GBP"];
export const CURRENCY_SYMBOL = { EUR: "€", USD: "$", GBP: "£" };

/** Testo libero (Discogs, vecchi dati) → id formato valido. */
export function normalizeFormat(raw) {
  const f = String(raw || "").toLowerCase();
  if (!f) return "";
  if (/^(vinil|vinyl|lp)/.test(f)) return "vinile";
  if (/^cd/.test(f)) return "cd";
  if (f.includes("cassett")) return "cassetta";
  if (/^(mp3|digital|file|flac)/.test(f)) return "digitale";
  return "altro";
}

export function decadeOf(year) {
  const y = parseInt(year, 10);
  return Number.isFinite(y) ? `${Math.floor(y / 10) * 10}s` : "";
}

// --- Forma dei dati ----------------------------------------------------

function toEntry(row) {
  const a = row.albums || {};
  const copies = [...(row.user_album_formats || [])].sort(
    (x, y) => new Date(x.created_at) - new Date(y.created_at)
  );
  return {
    id: row.id,
    albumId: a.id,
    title: a.title || "",
    artist: a.artist || "",
    year: a.year ? String(a.year) : "",
    coverUrl: a.cover_url || "",
    notes: row.notes || "",
    rating: row.rating,
    addedAt: row.added_at,
    key: normKey(a.artist, a.title),
    copies,
  };
}

const RANK = { posseduto: 3, da_vendere: 2, desiderato: 1 };

/** Stato "migliore" di un formato per un album: 'none' | 'posseduto' | 'da_vendere' | 'desiderato'. */
export function formatState(entry, format) {
  const mine = (entry?.copies || []).filter((c) => c.format === format);
  if (mine.length === 0) return { status: "none", count: 0, copies: [] };
  const best = mine.reduce((a, b) => (RANK[b.status] > RANK[a.status] ? b : a));
  return { status: best.status, count: mine.length, copies: mine };
}

// --- Store condiviso ---------------------------------------------------

let state = { entries: [], loading: false, loaded: false, error: "" };
const listeners = new Set();
function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export const getLibraryState = () => state;
export function subscribeLibrary(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}

let currentUserId = null;
let loadToken = 0;
const PAGE = 1000;

/** Ricarica l'intera libreria dell'utente corrente (a pagine, oltre il limite di 1000 righe). */
export async function reloadLibrary() {
  const token = ++loadToken;
  if (!isSupabaseConfigured || !currentUserId) {
    setState({ entries: [], loading: false, loaded: true, error: "" });
    return;
  }
  setState({ loading: true, error: "" });
  try {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("user_albums")
        .select("id, notes, rating, added_at, albums(id, title, artist, year, cover_url), user_album_formats(*)")
        .order("added_at", { ascending: false })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    if (token !== loadToken) return;
    setState({ entries: rows.map(toEntry), loading: false, loaded: true, error: "" });
  } catch (err) {
    if (token !== loadToken) return;
    setState({ entries: [], loading: false, loaded: true, error: err?.message || "Impossibile caricare la libreria." });
  }
}

let initialized = false;
export function initLibrary() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  currentUserId = getAuthState().user?.id ?? null;
  if (currentUserId) reloadLibrary();
  subscribeAuth(() => {
    const uid = getAuthState().user?.id ?? null;
    if (uid === currentUserId) return;
    currentUserId = uid;
    reloadLibrary();
  });
}
initLibrary();

// --- Scrittura ---------------------------------------------------------

function requireUser() {
  if (!isSupabaseConfigured) throw new Error("Il salvataggio non è disponibile su questa installazione.");
  const user = getAuthState().user;
  if (!user) throw new Error("Devi accedere per usare la libreria.");
  return user;
}

const asYear = (y) => {
  const n = parseInt(y, 10);
  return Number.isFinite(n) && n >= 1860 && n <= 2100 ? n : null;
};

/**
 * Aggiunge un album alla libreria (lo crea nel catalogo se manca) e, se
 * `format` è dato, crea subito la prima copia. Ritorna l'id user_albums.
 */
export async function addToLibrary({ title, artist, year, coverUrl, format = null, status = "desiderato" }) {
  requireUser();
  const { data, error } = await supabase.rpc("add_to_library", {
    p_title: title,
    p_artist: artist,
    p_year: asYear(year),
    p_cover_url: coverUrl || null,
    p_format: format,
    p_status: status,
  });
  if (error) throw error;
  await reloadLibrary();
  return data;
}

export const findEntry = (artist, title) => {
  const key = normKey(artist, title);
  return state.entries.find((e) => e.key === key) || null;
};

/** Aggiunge una copia a un album già in libreria. */
export async function addCopy(userAlbumId, format, status = "desiderato") {
  const user = requireUser();
  const { data, error } = await supabase
    .from("user_album_formats")
    .insert({ user_album_id: userAlbumId, user_id: user.id, format, status })
    .select()
    .single();
  if (error) throw error;
  patchEntry(userAlbumId, (e) => ({ ...e, copies: [...e.copies, data] }));
  return data;
}

export async function updateCopy(copyId, patch) {
  requireUser();
  const { data, error } = await supabase.from("user_album_formats").update(patch).eq("id", copyId).select().single();
  if (error) throw error;
  setState({
    entries: state.entries.map((e) => ({ ...e, copies: e.copies.map((c) => (c.id === copyId ? data : c)) })),
  });
  return data;
}

export async function deleteCopy(copyId) {
  requireUser();
  const { error } = await supabase.from("user_album_formats").delete().eq("id", copyId);
  if (error) throw error;
  setState({
    entries: state.entries.map((e) => ({ ...e, copies: e.copies.filter((c) => c.id !== copyId) })),
  });
}

/** Toglie l'album dalla libreria insieme a tutte le sue copie. */
export async function deleteAlbum(userAlbumId) {
  requireUser();
  const { error } = await supabase.from("user_albums").delete().eq("id", userAlbumId);
  if (error) throw error;
  setState({ entries: state.entries.filter((e) => e.id !== userAlbumId) });
}

function patchEntry(id, fn) {
  setState({ entries: state.entries.map((e) => (e.id === id ? fn(e) : e)) });
}

/** Prossimo stato al tap su un pulsante-formato: nessuno → lo voglio → ce l'ho → nessuno. */
export function nextStatus(current) {
  if (current === "none") return "desiderato";
  if (current === "desiderato") return "posseduto";
  return "none";
}

/**
 * Il "tap" sul pulsante-formato. `album` = { artist, title, year, coverUrl }
 * (anche un preferito non ancora in libreria). Aggiorna la schermata subito
 * (la store cambia prima della risposta del server) e ripristina se fallisce.
 * `confirmRemove` viene chiamata prima di togliere una copia: ritorna true/false.
 */
export async function cycleFormat(album, format, confirmRemove = () => true) {
  requireUser();
  const entry = findEntry(album.artist, album.title);
  const cur = formatState(entry, format);
  const next = nextStatus(cur.status);

  // Album non ancora in libreria: lo creo con la prima copia.
  if (!entry) {
    await addToLibrary({ ...album, format, status: "desiderato" });
    return;
  }

  const before = state.entries;
  try {
    if (next === "none") {
      if (!confirmRemove(cur)) return;
      const ids = cur.copies.map((c) => c.id);
      setState({
        entries: state.entries.map((e) =>
          e.id === entry.id ? { ...e, copies: e.copies.filter((c) => !ids.includes(c.id)) } : e
        ),
      });
      const { error } = await supabase.from("user_album_formats").delete().in("id", ids);
      if (error) throw error;
    } else if (cur.status === "none") {
      await addCopy(entry.id, format, next);
    } else {
      // lo-voglio → ce-l'ho: aggiorna la copia "migliore"
      const target = cur.copies[0];
      await updateCopy(target.id, { status: next });
    }
  } catch (err) {
    setState({ entries: before });
    throw err;
  }
}
