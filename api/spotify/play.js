// Avvia la riproduzione di un album sul dispositivo Spotify attivo dell'utente.
//
// Accetta due forme nel corpo:
//   { uri: "spotify:album:..." }   -> riproduce quello, diretto
//   { artist, title }             -> lo risolve prima con la ricerca Spotify
// La seconda esiste perche' in questo progetto **un URI Spotify non c'e'**: un
// album e' {artist, title, genre, year, description} dalla generazione al
// salvataggio, e i link "Ascolta su" dell'overlay sono ricerche, non album.
// Risolvere qui costa una chiamata in piu' (~200ms) e nessuno scope nuovo: la
// ricerca vuole solo un token valido.
//
// Il token scaduto (o in scadenza entro un minuto) viene RINNOVATO in modo
// trasparente con ./_refreshToken.js. Il 409 `token_expired` resta, ma ora
// significa una cosa sola e precisa: il refresh e' stato rifiutato, cioe'
// l'utente ha revocato l'accesso da Spotify o ha cambiato password. Li' un
// nuovo collegamento serve davvero.
//
// Nessun gemello in netlify/functions/: vedi CLAUDE.md, "Deploy — Vercel".

import { createClient } from "@supabase/supabase-js";
import { refreshAccessToken } from "./_refreshToken.js";

// Margine di sicurezza: un token che scade fra 3 secondi e' gia' scaduto per
// chi deve ancora fare due chiamate di rete.
const MARGINE_SCADENZA_MS = 60 * 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(res, statusCode, body) {
  const headers = { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" };
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  return res.status(statusCode).send(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch {
      return {};
    }
  }
  return {};
}

// --- corrispondenza titolo/artista per la ricerca -----------------------
// Volutamente piu' leggera di quella di cover.js: qui non si sceglie fra
// candidati ambigui pescati nel mucchio, si controlla che il primo risultato
// di una ricerca fatta con artista E titolo esatti sia davvero quel disco.
// Serve a non far partire l'album sbagliato in salotto.
function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*[([][^)\]]*[)\]]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function somiglia(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

async function cercaAlbum(accessToken, artist, title) {
  const q = encodeURIComponent(`album:${title} artist:${artist}`);
  const url = `https://api.spotify.com/v1/search?q=${q}&type=album&limit=5`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) return { status: res.status, uri: null };

  const data = await res.json().catch(() => null);
  const items = data?.albums?.items;
  if (!Array.isArray(items)) return { status: 200, uri: null };

  for (const it of items) {
    const credito = (it.artists || []).map((a) => a.name).join(" ");
    if (somiglia(it.name, title) && somiglia(credito, artist)) {
      return { status: 200, uri: it.uri };
    }
  }
  return { status: 200, uri: null };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    return res.status(200).send("");
  }
  if (req.method !== "POST") return json(res, 405, { error: "Metodo non consentito" });

  const { PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json(res, 503, { error: "not_configured" });
  }

  const token = String(req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!token) return json(res, 401, { error: "unauthorized" });

  const supabase = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data: auth, error: authError } = await supabase.auth.getUser(token);
  if (authError || !auth || !auth.user) return json(res, 401, { error: "unauthorized" });

  const body = await readBody(req);
  const uriRichiesto = body.uri ? String(body.uri).trim() : "";
  const artist = body.artist ? String(body.artist).trim() : "";
  const title = body.title ? String(body.title).trim() : "";
  if (!uriRichiesto && !(artist && title)) {
    return json(res, 400, { error: "missing_uri" });
  }

  // --- token dell'utente ---
  const { data: account, error: accountError } = await supabase
    .from("spotify_accounts")
    .select("access_token, expires_at")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (accountError) {
    console.error("spotify_accounts: lettura fallita —", accountError.message, accountError.code || "");
    return json(res, 500, { error: "play_failed" });
  }
  if (!account) return json(res, 404, { error: "not_connected" });

  // --- rinnovo trasparente ---
  let accessToken = account.access_token;
  const scadeTraMs = new Date(account.expires_at).getTime() - Date.now();
  if (!Number.isFinite(scadeTraMs) || scadeTraMs < MARGINE_SCADENZA_MS) {
    try {
      accessToken = await refreshAccessToken(supabase, auth.user.id);
    } catch (e) {
      // Si distingue fra "non si recupera" e "riprova": mandare qualcuno a
      // ricollegare l'account perche' Spotify ha avuto un 503 sarebbe un
      // consiglio sbagliato.
      if (e.code === "not_connected") return json(res, 404, { error: "not_connected" });
      if (e.code === "not_configured") return json(res, 503, { error: "not_configured" });
      if (e.code === "refresh_rejected") return json(res, 409, { error: "token_expired" });
      return json(res, 500, { error: "play_failed" });
    }
  }

  // --- risoluzione, se serve ---
  let uri = uriRichiesto;
  if (!uri) {
    const esito = await cercaAlbum(accessToken, artist, title);
    // 401 dalla ricerca: il token e' morto prima della sua scadenza dichiarata
    // (revocato dall'utente, password cambiata). Per chi guarda lo schermo e'
    // la stessa cosa di un token scaduto, e il messaggio esiste gia'.
    if (esito.status === 401) return json(res, 409, { error: "token_expired" });
    if (!esito.uri) return json(res, 404, { error: "album_not_found" });
    uri = esito.uri;
  }

  // --- riproduzione ---
  let playRes;
  try {
    playRes = await fetch("https://api.spotify.com/v1/me/player/play", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ context_uri: uri }),
    });
  } catch (e) {
    console.error("Spotify play (rete):", e && e.message);
    return json(res, 500, { error: "play_failed" });
  }

  if (playRes.status === 204) return json(res, 200, { ok: true, uri });
  if (playRes.status === 404) return json(res, 404, { error: "no_active_device" });
  if (playRes.status === 403) return json(res, 403, { error: "premium_required" });
  if (playRes.status === 401) return json(res, 409, { error: "token_expired" });

  const dettaglio = await playRes.text().catch(() => "");
  console.error("Spotify play:", playRes.status, dettaglio.slice(0, 200));
  return json(res, 500, { error: "play_failed" });
}
