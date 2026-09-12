// Rinnovo dell'access token Spotify. NON e' un endpoint.
//
// Il prefisso `_` non e' decorativo: su Vercel ogni file dentro `api/`
// diventa una route, tranne quelli che iniziano con underscore. E' l'unico
// modo di tenere un modulo condiviso qui dentro senza esporlo al mondo —
// e questo modulo usa il refresh token, che non deve essere raggiungibile
// da fuori in nessuna forma.
// (Sul lato Netlify il problema era lo stesso e la soluzione sarebbe una
// sottocartella `_`-prefixata: vedi CLAUDE.md, "Funzioni Netlify". Qui non
// serve, il flusso Spotify vive solo su Vercel.)
//
// Chi chiama passa il client Supabase gia' inizializzato con la service role
// key: le funzioni ne creano uno per invocazione, inutile farne un secondo.

/**
 * Rinnova l'access token di un utente e aggiorna `spotify_accounts`.
 *
 * @param {object} supabase client Supabase con service role
 * @param {string} userId
 * @returns {Promise<string>} il nuovo access_token
 * @throws {Error} con `.code`: not_connected | not_configured |
 *   refresh_rejected (il refresh token non vale piu': serve un nuovo login) |
 *   refresh_failed (guasto passeggero: rete, 5xx di Spotify)
 */
export async function refreshAccessToken(supabase, userId) {
  const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } = process.env;
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
    throw errore("not_configured", "Credenziali Spotify assenti.");
  }

  const { data: account, error: readError } = await supabase
    .from("spotify_accounts")
    .select("refresh_token")
    .eq("user_id", userId)
    .maybeSingle();

  if (readError) {
    console.error("spotify_accounts: lettura per refresh fallita —", readError.message, readError.code || "");
    throw errore("refresh_failed", readError.message);
  }
  if (!account) throw errore("not_connected", "Nessun account Spotify collegato.");
  if (!account.refresh_token) throw errore("refresh_rejected", "Refresh token assente.");

  const basicAuth = Buffer.from(
    `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
  ).toString("base64");

  let res;
  try {
    res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: account.refresh_token,
      }),
    });
  } catch (e) {
    console.error("Spotify refresh (rete):", e && e.message);
    throw errore("refresh_failed", e && e.message);
  }

  if (!res.ok) {
    // Si logga lo status e il messaggio, mai il corpo con i token.
    const dettaglio = await res.text().catch(() => "");
    console.error("Spotify refresh:", res.status, dettaglio.slice(0, 200));
    // `invalid_grant` = l'utente ha revocato l'accesso dalla sua pagina
    // Spotify, o ha cambiato password. Non si recupera ritentando: serve un
    // collegamento nuovo. Tutto il resto (5xx, rate limit) e' passeggero.
    const revocato = res.status === 400 || /invalid_grant/i.test(dettaglio);
    throw errore(revocato ? "refresh_rejected" : "refresh_failed", `HTTP ${res.status}`);
  }

  const dati = await res.json().catch(() => null);
  if (!dati || !dati.access_token) throw errore("refresh_failed", "Risposta senza access_token.");

  const patch = {
    access_token: dati.access_token,
    expires_at: new Date(
      Date.now() + (Number(dati.expires_in) || 3600) * 1000
    ).toISOString(),
    updated_at: new Date().toISOString(),
  };
  // Spotify al rinnovo NON rimanda quasi mai un refresh_token, e quello
  // vecchio resta valido: si omette la colonna, non si scrive null. La
  // colonna e' NOT NULL (migration 0007), quindi passarla vuota farebbe
  // fallire l'update — ma anche se fosse nullable, cancellare il refresh
  // token significherebbe scollegare l'utente al primo rinnovo riuscito.
  if (dati.refresh_token) patch.refresh_token = dati.refresh_token;
  if (dati.scope) patch.scope = dati.scope;

  const { error: writeError } = await supabase
    .from("spotify_accounts")
    .update(patch)
    .eq("user_id", userId);

  if (writeError) {
    // Il token nuovo e' valido lo stesso: lo restituiamo e la riproduzione
    // riesce. Ma va saputo, perche' significa che al prossimo giro si
    // ripartira' da quello vecchio e si rifara' un refresh inutile.
    console.error("spotify_accounts: update dopo refresh fallita —", writeError.message, writeError.code || "");
  }

  return dati.access_token;
}

function errore(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}
