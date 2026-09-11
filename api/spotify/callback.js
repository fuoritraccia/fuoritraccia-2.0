// Ritorno da Spotify: scambia il `code` con i token e salva l'account.
//
// Ci arriva il browser dell'utente, mandato da Spotify — non una fetch. Per
// questo ogni uscita e' un redirect verso /profilo con un parametro che dice
// com'e' andata, invece di un JSON che nessuno leggerebbe.
//
// Il `Location` e' RELATIVO di proposito: cosi' non c'e' nessun dominio
// incollato nel codice. (La versione Astro di questa route, eseguita al
// build, ci scriveva dentro l'indirizzo preso da `site` in astro.config —
// che non e' detto sia ancora quello giusto.)
//
// Nessun gemello in netlify/functions/: vedi CLAUDE.md, "Deploy — Vercel".

import { createClient } from "@supabase/supabase-js";

function redirect(res, path) {
  res.setHeader("Location", path);
  res.setHeader("Cache-Control", "no-store");
  return res.status(302).send("");
}

const KO = (res, motivo) => redirect(res, `/profilo?spotify_error=${motivo}`);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Content-Type", "application/json");
    return res.status(405).send(JSON.stringify({ error: "Metodo non consentito" }));
  }

  const params = req.query || {};
  const code = params.code ? String(params.code) : "";
  const state = params.state ? String(params.state) : "";
  const errorParam = params.error ? String(params.error) : "";

  // L'utente puo' aver negato il permesso: e' un esito, non un guasto.
  if (errorParam) return KO(res, encodeURIComponent(errorParam));
  if (!code || !state) return KO(res, "missing_params");

  const {
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
    SPOTIFY_REDIRECT_URI,
    PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  } = process.env;

  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !SPOTIFY_REDIRECT_URI) {
    return KO(res, "not_configured");
  }
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return KO(res, "not_configured");
  }

  const supabase = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // 1. Recupera lo state: e' la protezione CSRF e insieme il collegamento
  // all'utente che ha avviato il flusso (da Spotify non torna nient'altro
  // che lo identifichi).
  const { data: stateRow, error: stateError } = await supabase
    .from("spotify_oauth_state")
    .select("user_id, expires_at")
    .eq("state", state)
    .maybeSingle();

  if (stateError) {
    console.error("spotify_oauth_state: lettura fallita —", stateError.message, stateError.code || "");
    return KO(res, "state_lookup_failed");
  }
  if (!stateRow) return KO(res, "invalid_state");

  // Consuma subito, prima ancora di controllarne la scadenza: uno state
  // usato e' bruciato comunque, anche se l'esito sara' un errore.
  const { error: delError } = await supabase
    .from("spotify_oauth_state")
    .delete()
    .eq("state", state);
  if (delError) {
    // Non blocca il collegamento, ma va saputo: uno state che non si
    // cancella e' uno state riutilizzabile finche' non scade.
    console.warn("spotify_oauth_state: delete fallita —", delError.message, delError.code || "");
  }

  if (new Date(stateRow.expires_at) < new Date()) return KO(res, "expired_state");

  // 2. Scambia il code con i token.
  const basicAuth = Buffer.from(
    `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
  ).toString("base64");

  let tokenData;
  try {
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: SPOTIFY_REDIRECT_URI,
      }),
    });
    if (!tokenRes.ok) {
      // Si logga lo status e il messaggio di Spotify, mai il corpo con i
      // token. `invalid_grant` qui vuol dire quasi sempre redirect_uri che
      // non combacia con quella registrata nella dashboard Spotify.
      const detail = await tokenRes.text().catch(() => "");
      console.error("Spotify token exchange:", tokenRes.status, detail.slice(0, 200));
      return KO(res, "token_exchange_failed");
    }
    tokenData = await tokenRes.json();
  } catch (e) {
    console.error("Spotify token exchange (rete):", e && e.message);
    return KO(res, "token_exchange_failed");
  }

  if (!tokenData || !tokenData.access_token) return KO(res, "token_exchange_failed");

  // 3. Chi e' su Spotify: serve solo a mostrare "connesso come ...".
  // Se fallisce non e' un motivo per buttare via un collegamento riuscito.
  let me = null;
  try {
    const meRes = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    me = meRes.ok ? await meRes.json() : null;
  } catch {
    me = null;
  }

  // 4. Salva. `onConflict: "user_id"` aggancia la primary key della tabella:
  // ricollegare Spotify aggiorna la riga esistente invece di aggiungerne una
  // seconda, che lascerebbe due token buoni e nessun modo di sapere quale
  // usare.
  const expiresAt = new Date(
    Date.now() + (Number(tokenData.expires_in) || 3600) * 1000
  ).toISOString();

  // `scope` e `refresh_token` sono NOT NULL nello schema (migration 0007):
  // niente null qui dentro. Allo scambio del code Spotify li restituisce
  // sempre entrambi; se un giorno non lo facesse, l'insert fallisce con un
  // errore chiaro nei log invece di scrivere una riga monca.
  const riga = {
    user_id: stateRow.user_id,
    access_token: tokenData.access_token,
    expires_at: expiresAt,
    scope: tokenData.scope || "",
    spotify_user_id: (me && me.id) || null,
    updated_at: new Date().toISOString(),
  };
  // Al RINNOVO, invece, Spotify spesso non rimanda il refresh_token, e quello
  // vecchio resta valido: si omette la colonna, non si passa null — che su una
  // colonna NOT NULL farebbe fallire l'update e su una nullable cancellerebbe
  // l'unica cosa che tiene in piedi il collegamento.
  if (tokenData.refresh_token) riga.refresh_token = tokenData.refresh_token;

  const { error: upsertError } = await supabase
    .from("spotify_accounts")
    .upsert(riga, { onConflict: "user_id" });

  if (upsertError) {
    console.error("spotify_accounts: upsert fallita —", upsertError.message, upsertError.code || "");
    return KO(res, "save_failed");
  }

  return redirect(res, "/profilo?spotify_connected=1");
}
