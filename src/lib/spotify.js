import { supabase, isSupabaseConfigured } from "./supabase";
import { getAuthState, subscribeAuth } from "./auth";

/**
 * Stato del collegamento Spotify e comando di riproduzione.
 *
 * La lettura va fatta SEMPRE elencando le colonne: su `spotify_accounts` i
 * grant sono per colonna (migration 0007), quindi un `select *` fallisce con
 * "permission denied". `access_token` e `refresh_token` non sono leggibili da
 * qui di proposito — chi deve usarli passa da una funzione serverless.
 *
 * L'esito viene tenuto in cache a livello di modulo, per utente: l'overlay di
 * dettaglio si apre e si chiude di continuo, e non ha senso interrogare il
 * database a ogni apertura. La cache si azzera quando cambia l'utente.
 */

let cacheUid = null;
let cache = null;
let inFlight = null;

subscribeAuth(() => {
  const uid = getAuthState().user?.id ?? null;
  if (uid !== cacheUid) {
    cacheUid = uid;
    cache = null;
    inFlight = null;
  }
});

const SCOLLEGATO = { connected: false, expiresAt: null, spotifyUserId: null };

/** @returns {Promise<{connected:boolean, expiresAt:string|null, spotifyUserId:string|null}>} */
export async function getSpotifyConnection() {
  if (!isSupabaseConfigured) return SCOLLEGATO;
  const uid = getAuthState().user?.id ?? null;
  if (!uid) return SCOLLEGATO;

  if (cacheUid === uid && cache) return cache;
  if (cacheUid === uid && inFlight) return inFlight;

  cacheUid = uid;
  inFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from("spotify_accounts")
        .select("user_id, spotify_user_id, expires_at")
        .eq("user_id", uid)
        .maybeSingle();
      if (error) {
        console.warn("spotify_accounts: lettura fallita —", error.message, error.code || "");
        return SCOLLEGATO;
      }
      const esito = data
        ? {
            connected: true,
            expiresAt: data.expires_at || null,
            spotifyUserId: data.spotify_user_id || null,
          }
        : SCOLLEGATO;
      cache = esito;
      return esito;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/** Da chiamare dopo un collegamento o uno scollegamento. */
export function invalidateSpotifyConnection() {
  cache = null;
  inFlight = null;
}

/**
 * Avvia la riproduzione sul dispositivo Spotify attivo dell'utente.
 * Passa `artist`+`title` (nel progetto non esiste un URI Spotify: lo risolve
 * la funzione) oppure direttamente `uri`.
 *
 * @returns {Promise<{ok:true}>} in caso di successo
 * @throws {Error} con `.code` = uno dei codici della funzione
 *   (not_connected, token_expired, no_active_device, premium_required,
 *    album_not_found, play_failed, unauthorized)
 */
export async function playAlbum({ uri, artist, title }) {
  const token = getAuthState().session?.access_token;
  if (!token) {
    const e = new Error("unauthorized");
    e.code = "unauthorized";
    throw e;
  }

  const res = await fetch("/api/spotify/play", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(uri ? { uri } : { artist, title }),
  });

  const body = await res.json().catch(() => null);
  if (res.ok && body?.ok) return { ok: true };

  const e = new Error(body?.error || "play_failed");
  e.code = body?.error || "play_failed";
  // Un token rifiutato ora vuol dire che il collegamento non vale piu': la
  // prossima apertura dell'overlay deve rileggerlo, non fidarsi della cache.
  if (e.code === "token_expired" || e.code === "not_connected") {
    invalidateSpotifyConnection();
  }
  throw e;
}
