import { supabase, isSupabaseConfigured } from "./supabase";
import { getAuthState, subscribeAuth } from "./auth";
import { readCover } from "./coverCache";
import { addToLibrary, reloadLibrary } from "./collection";

/**
 * Preferiti — legati all'ACCOUNT, non al browser.
 *
 * Prima questo modulo scriveva in localStorage: i salvati erano per-dispositivo,
 * non seguivano l'account e restavano a schermo anche dopo il logout. Ora la
 * sorgente unica è la tabella Supabase `favorites` (migration 0006). Senza
 * login non si salva: non esiste più un percorso di riserva locale.
 *
 * Stesso schema di `auth.js`: stato a livello di MODULO + subscribe, così
 * tutte le isole leggono la stessa lista e si aggiornano insieme. Lo store è
 * agganciato a `subscribeAuth`: quando l'utente esce, `items` si svuota e
 * ogni superficie che lo osserva si ripulisce da sola.
 */

export const TABLE = "favorites";

// Chiave del vecchio salvataggio locale anonimo. Non la leggiamo e non la
// scriviamo più: la rimuoviamo una volta sola, per non lasciare in giro dati
// che l'interfaccia non mostra e che l'utente non può più gestire.
const LEGACY_KEY = "fuoritraccia_library";

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Identità di un album, lato client e lato DB (colonna `album_key`). */
export function albumId(artist, title) {
  return `${slugify(artist)}--${slugify(title)}`;
}

/** Riga del DB → forma "album" che card e overlay già si aspettano. */
function rowToAlbum(row) {
  return {
    id: row.album_key,
    rowId: row.id,
    artist: row.artist,
    title: row.title,
    genre: row.genre || "",
    year: row.year || "",
    description: row.description || "",
    coverUrl: row.cover_url || "",
    savedAt: row.saved_at,
  };
}

// --- Store condiviso ---------------------------------------------------

let state = { items: [], loading: false, loaded: false, error: "" };
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getFavoritesState() {
  return state;
}

export function subscribeFavorites(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitChange(artist, title, saved) {
  window.dispatchEvent(
    new CustomEvent("ft:favorite-changed", { detail: { artist, title, saved } })
  );
}

// --- Caricamento -------------------------------------------------------

let currentUserId = null;
let loadToken = 0;

/**
 * Ricarica la lista per l'utente corrente. Senza utente svuota SUBITO, in
 * modo sincrono: è questo che fa sparire i preferiti dall'interfaccia
 * nell'istante del logout, senza aspettare nessuna risposta di rete.
 */
async function reload() {
  const token = ++loadToken;

  if (!isSupabaseConfigured || !currentUserId) {
    setState({ items: [], loading: false, loaded: true, error: "" });
    return;
  }

  setState({ loading: true, error: "" });
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select("*")
      .order("saved_at", { ascending: false });
    if (token !== loadToken) return; // superata da un caricamento più recente
    if (error) throw error;
    setState({
      items: (data || []).map(rowToAlbum),
      loading: false,
      loaded: true,
      error: "",
    });
  } catch (err) {
    if (token !== loadToken) return;
    setState({
      items: [],
      loading: false,
      loaded: true,
      error: err?.message || "Impossibile caricare i preferiti.",
    });
  }
}

let initialized = false;
function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* storage bloccato: pazienza */
  }

  currentUserId = getAuthState().user?.id ?? null;
  if (currentUserId) reload();

  subscribeAuth(() => {
    const uid = getAuthState().user?.id ?? null;
    if (uid === currentUserId) return; // stesso utente: niente da rifare
    currentUserId = uid;
    reload();
  });
}
init();

// --- Lettura -----------------------------------------------------------

/** true se quell'album è tra i preferiti di `items` (lista dello store). */
export function isSavedIn(items, artist, title) {
  const id = albumId(artist, title);
  return (items || []).some((a) => a.id === id);
}

/**
 * Lista dei preferiti, caricandola se non è ancora arrivata. Usata da chi ha
 * bisogno del dato una volta sola in un flusso async (ScopriApp), non dalle
 * superfici che si limitano a osservare lo store.
 */
export async function listFavorites() {
  if (!isSupabaseConfigured || !getAuthState().user) return [];
  if (!state.loaded || state.error) await reload();
  return state.items;
}

// --- Scrittura ---------------------------------------------------------

function requireUser() {
  if (!isSupabaseConfigured) {
    throw new Error("Il salvataggio non è disponibile su questa installazione.");
  }
  const user = getAuthState().user;
  if (!user) throw new Error("Devi accedere per salvare un album.");
  return user;
}

/**
 * Aggiunge un album ai preferiti dell'utente loggato.
 * `ignoreDuplicates` rende l'insert un ON CONFLICT DO NOTHING: salvare due
 * volte lo stesso disco non è un errore, e non serve il privilegio di update.
 */
export async function addFavorite(album) {
  const user = requireUser();
  const id = albumId(album.artist, album.title);

  // La copertina che l'utente sta guardando in questo momento e' gia' stata
  // risolta da AlbumCover e sta nella cache client. Un album generato da
  // Gemini NON la porta con se' (lo schema e' artista/titolo/genere/anno/
  // descrizione), quindi senza questo passaggio `cover_url` restava sempre
  // NULL e la Libreria rimetteva in coda una richiesta per ogni disco, a ogni
  // apertura. Salvandola qui, la Libreria non chiama piu' il server: vedi
  // il ramo `if (coverUrl)` in AlbumCover.
  let cover = album.coverUrl || "";
  if (!cover) {
    const inCache = readCover(album.artist, album.title);
    if (inCache && inCache.url) cover = inCache.url;
  }

  const { data, error } = await supabase
    .from(TABLE)
    .upsert(
      {
        user_id: user.id,
        album_key: id,
        artist: album.artist,
        title: album.title,
        genre: album.genre || null,
        year: album.year ? String(album.year) : null,
        description: album.description || null,
        cover_url: cover || null,
      },
      { onConflict: "user_id,album_key", ignoreDuplicates: true }
    )
    .select()
    .maybeSingle();

  if (error) throw error;

  // Specchio nel catalogo unico (user_albums): ciò che salvi da Scopri compare anche lì.
  // Best-effort: se fallisce, il preferito resta salvato comunque.
  addToLibrary({ title: album.title, artist: album.artist, year: album.year, coverUrl: cover }).catch((e) =>
    console.warn("catalogo: salvataggio specchio non riuscito", e?.message || e)
  );

  // data è null quando la riga c'era già: teniamo comunque lo store allineato.
  const saved = data
    ? rowToAlbum(data)
    : {
        id,
        rowId: null,
        artist: album.artist,
        title: album.title,
        genre: album.genre || "",
        year: album.year ? String(album.year) : "",
        description: album.description || "",
        coverUrl: cover,
        savedAt: new Date().toISOString(),
      };

  if (!state.items.some((a) => a.id === id)) {
    setState({ items: [saved, ...state.items] });
  }
  emitChange(album.artist, album.title, true);
  return saved;
}

/** Toglie un album dai preferiti dell'utente loggato. */
export async function removeFavorite(artist, title) {
  const user = requireUser();
  const id = albumId(artist, title);

  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq("user_id", user.id)
    .eq("album_key", id);
  if (error) throw error;

  // Specchio: toglie l'album dal catalogo unico solo se non ha copie (vinile/CD/digitale).
  supabase
    .rpc("remove_saved_album", { p_title: title, p_artist: artist })
    .then(({ error: e }) => { if (!e) reloadLibrary(); });

  setState({ items: state.items.filter((a) => a.id !== id) });
  emitChange(artist, title, false);
}

// --- Utility pure ------------------------------------------------------

export function distinctValues(albums, key) {
  return [...new Set(albums.map((a) => a[key]).filter(Boolean))].sort();
}
