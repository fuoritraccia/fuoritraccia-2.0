// Avvio del collegamento a Spotify (OAuth Authorization Code).
//
// Il client chiama questa funzione con il proprio access token Supabase in
// `Authorization: Bearer <token>`; qui si verifica chi e', si registra uno
// `state` usa-e-getta legato a lui (tabella spotify_oauth_state, migration
// 0007) e si restituisce l'URL a cui mandarlo. Il ritorno da Spotify lo
// raccoglie api/spotify/callback.js.
//
// Perche' `api/` e non `src/pages/api/`: il sito e' statico (SSG). Una route
// Astro in src/pages verrebbe eseguita AL BUILD, e il suo esito congelato in
// un file — un endpoint che risponde sempre la stessa cosa a tutti. Le
// funzioni serverless di Vercel girano invece a ogni richiesta.
//
// Nessun gemello in netlify/functions/: Netlify e' dismessa (vedi CLAUDE.md,
// "Deploy — Vercel"). Questo flusso nasce solo su Vercel.

import { createClient } from "@supabase/supabase-js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

// streaming + controllo riproduzione servono al Web Playback SDK;
// user-read-email solo per mostrare "connesso come ...".
const SCOPES = [
  "streaming",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-email",
].join(" ");

const STATE_TTL_MS = 10 * 60 * 1000;

function json(res, statusCode, body, extraHeaders = {}) {
  const headers = { ...CORS, "Content-Type": "application/json", ...extraHeaders };
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  return res.status(statusCode).send(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    return res.status(200).send("");
  }
  if (req.method !== "GET") return json(res, 405, { error: "Metodo non consentito" });

  const {
    SPOTIFY_CLIENT_ID,
    SPOTIFY_REDIRECT_URI,
    PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  } = process.env;

  // process.env, non import.meta.env: quest'ultima viene sostituita da Vite
  // al build e non legge le variabili a runtime. Qui serve il valore vero
  // impostato su Vercel, e per un segreto e' anche l'unica forma che non
  // rischia di finire in un bundle.
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_REDIRECT_URI) {
    return json(res, 503, { error: "Spotify non e' configurato su questo ambiente." });
  }
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json(res, 503, { error: "L'account non e' configurato su questo ambiente." });
  }

  const token = String(req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!token) return json(res, 401, { error: "Devi accedere per collegare Spotify." });

  const supabase = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data || !data.user) {
    return json(res, 401, { error: "Sessione non valida. Accedi di nuovo." });
  }

  const state = crypto.randomUUID();
  const { error: insErr } = await supabase.from("spotify_oauth_state").insert({
    state,
    user_id: data.user.id,
    expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString(),
  });

  // supabase-js NON lancia sugli errori PostgREST, li restituisce. Se non si
  // guardasse `error`, l'utente partirebbe verso Spotify con uno state che
  // nel database non esiste, e il callback lo rifiuterebbe senza che nessuno
  // sappia perche'.
  if (insErr) {
    console.error("spotify_oauth_state: insert fallita —", insErr.message, insErr.code || "");
    return json(res, 500, { error: "Non riesco ad avviare il collegamento. Riprova." });
  }

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: SPOTIFY_REDIRECT_URI,
    scope: SCOPES,
    state,
  });

  return json(
    res,
    200,
    { url: `https://accounts.spotify.com/authorize?${params}` },
    { "Cache-Control": "no-store" }
  );
}
