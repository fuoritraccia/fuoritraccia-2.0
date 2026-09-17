// Risolutore dei link di ascolto di un album: Spotify, Apple Music, YouTube
// e YouTube Music. Risponde alla scheda di dettaglio (AlbumDetailOverlay).
//
// Nessun gemello in netlify/functions/: la regola delle due copie vale per le
// cinque funzioni storiche, questa nasce dopo la dismissione di Netlify e vive
// solo su Vercel (vedi CLAUDE.md, "Deploy — Vercel"). Il client la chiama a
// /api/links diretto, non via /.netlify/functions/.
//
// PERCHE' LA CACHE E' LA PARTE IMPORTANTE. La YouTube Data API v3 concede
// ~100 ricerche al giorno nel piano gratuito: una risoluzione ripetuta a ogni
// apertura di scheda la esaurirebbe in una sessione di prova. Ogni album si
// risolve UNA volta e finisce in public.album_links (migration 0008), con lo
// stesso pattern di cover_cache: si scrive anche l'esito negativo, perche'
// "cercato e non trovato" e "mai cercato" sono due cose diverse.
//
// COSA NON SI FA MAI: linkare un album non verificato. Spotify e Apple Music
// passano dallo stesso matching severo delle copertine (Dice >= 0.85 su
// artista e titolo); se nessun candidato lo supera, il pulsante non compare.
// Un link che porta al disco sbagliato e' peggio di un pulsante in meno.
//
// Amazon Music non e' qui: non esiste un'API self-service, quindi il suo link
// e' una pura URL di ricerca che il client costruisce da src/data/streaming.js
// senza chiedere niente a nessuno.

// Import STATICO: @vercel/nft traccia le dipendenze al build guardando gli
// import, e un `await import()` puo' sfuggirgli. Se il modulo non finisce nel
// bundle la cache si spegne in silenzio — e' gia' successo su api/cover.js.
import { createClient } from "@supabase/supabase-js";

// --- soglie di similarita' (Dice sui bigrammi, 0..1) ---
const ARTIST_MIN = 0.85;
const TITLE_MIN = 0.85;

// --- quanto dura un esito ---------------------------------------------
// Negativo: come le copertine, si riprova dopo un mese (i cataloghi cambiano).
const NEGATIVE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// Guasto passeggero (rete, 5xx, 429): si riprova a breve.
const RIPROVA_BREVE_MS = 60 * 60 * 1000;

const PIATTAFORME = ["spotify", "apple", "youtube"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(res, statusCode, body, extraHeaders = {}) {
  const headers = { ...CORS, "Content-Type": "application/json", ...extraHeaders };
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  return res.status(statusCode).send(JSON.stringify(body));
}

async function fetchWithTimeout(url, opts = {}, ms = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// --- normalizzazione e similarita' --------------------------------------
// Copia deliberata di api/cover.js. Le funzioni serverless di questo progetto
// non condividono moduli (vedi CLAUDE.md, "Convenzioni"): ogni file e' a se'.
// Qui conta anche che le due cache normalizzino allo STESSO modo, cosi'
// cover_cache e album_links parlano dello stesso disco con la stessa chiave.
const EDITION_NOISE =
  /\b(remaster(ed)?|deluxe( edition)?|expanded( edition)?|anniversary( edition)?|super deluxe|special edition|collector'?s edition|bonus track version|bonus tracks?|mono version|stereo version|mono|stereo|the remasters|reissue|explicit|clean|single|e\.?p\.?)\b/g;

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // accenti
    .replace(/\s*[\(\[][^)\]]*[\)\]]/g, " ") // (…) […]
    .replace(/\s+-\s+(single|ep|e\.p\.)\b.*$/i, " ") // "- Single", "- EP"
    .replace(EDITION_NOISE, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+/, "") // articolo iniziale
    .trim();
}

function bigrams(s) {
  const out = new Map();
  const clean = s.replace(/\s+/g, "");
  for (let i = 0; i < clean.length - 1; i++) {
    const bg = clean.slice(i, i + 2);
    out.set(bg, (out.get(bg) || 0) + 1);
  }
  return out;
}

function dice(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  let total = 0;
  for (const [, c] of A) total += c;
  for (const [, c] of B) total += c;
  for (const [bg, c] of A) {
    if (B.has(bg)) inter += Math.min(c, B.get(bg));
  }
  return (2 * inter) / total;
}

function tokens(s) {
  return String(s || "").split(" ").filter(Boolean);
}

function allTokensIn(needle, haystack) {
  if (!needle.length) return false;
  const h = new Set(haystack);
  return needle.every((t) => h.has(t));
}

function matchOk(candArtist, candTitle, wantArtist, wantTitle) {
  const ca = normalize(candArtist);
  const wa = normalize(wantArtist);
  const ct = normalize(candTitle);
  const wt = normalize(wantTitle);

  const aDice = dice(ca, wa);
  const tDice = dice(ct, wt);

  // Artista: accetta anche quando il nome cercato e' interamente contenuto nel
  // credito del candidato (es. "Fela Kuti" dentro "Fela Ransome-Kuti & Africa 70").
  const artistOk = ca === wa || aDice >= ARTIST_MIN || allTokensIn(tokens(wa), tokens(ca));

  // Titolo: piu' severo. Stesso insieme di parole (>= 2) oppure similarita'
  // alta, cosi' "Blue" non pesca "Blue Train".
  const wtT = tokens(wt);
  const ctT = tokens(ct);
  const titleOk =
    ct === wt ||
    tDice >= TITLE_MIN ||
    (wtT.length >= 2 && allTokensIn(wtT, ctT) && allTokensIn(ctT, wtT));

  return {
    score: aDice + tDice,
    ok: artistOk && titleOk,
  };
}

// --- esiti di una risoluzione -------------------------------------------
// `spenta` non e' un esito come gli altri: vuol dire che la fonte non e'
// configurata (manca la chiave). NON va scritta in cache — altrimenti il
// giorno in cui la chiave arriva l'album resterebbe marcato "non trovato" per
// trenta giorni senza che nessuno abbia mai cercato davvero.
const SPENTA = { stato: "spenta" };
const ok = (url) => ({ stato: "ok", url });
const nessuno = () => ({ stato: "none", riprovaDopo: new Date(Date.now() + NEGATIVE_TTL_MS) });
const riprova = (quando) => ({
  stato: "riprova",
  riprovaDopo: quando || new Date(Date.now() + RIPROVA_BREVE_MS),
});

// --- Spotify: Client Credentials Flow ------------------------------------
// Token a livello di APPLICAZIONE, non dell'utente: qui non si tocca nessun
// account, si legge solo il catalogo pubblico. Niente a che vedere con
// api/spotify/* (OAuth dell'utente, riproduzione): quella e' un'altra
// funzione, e questo pulsante resta un link che esce dal sito.
//
// Il token vale un'ora. La cache e' a livello di MODULO: sopravvive fra
// invocazioni sulla stessa lambda calda, e nel caso peggiore costa una
// chiamata in piu' a ogni cold start.
let tokenApp = { valore: null, scade: 0 };

async function spotifyToken() {
  // process.env, non import.meta.env: quest'ultima la sostituisce Vite al
  // build e per un segreto e' la forma che rischia di finire in un bundle.
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return { stato: "spenta" };

  if (tokenApp.valore && Date.now() < tokenApp.scade) {
    return { stato: "ok", token: tokenApp.valore };
  }

  let res;
  try {
    res = await fetchWithTimeout("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      },
      body: "grant_type=client_credentials",
    });
  } catch (e) {
    console.warn("spotify token (rete):", e && e.message);
    return { stato: "riprova" };
  }

  if (!res.ok) {
    const dettaglio = await res.text().catch(() => "");
    console.warn("spotify token:", res.status, dettaglio.slice(0, 200));
    return { stato: "riprova" };
  }

  const data = await res.json().catch(() => null);
  if (!data || !data.access_token) return { stato: "riprova" };

  // Un minuto di margine: un token che scade fra tre secondi e' gia' scaduto
  // per chi deve ancora fare una chiamata di rete.
  tokenApp = {
    valore: data.access_token,
    scade: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60000,
  };
  return { stato: "ok", token: tokenApp.valore };
}

async function daSpotify(artist, title) {
  const t = await spotifyToken();
  if (t.stato !== "ok") return t.stato === "spenta" ? SPENTA : riprova();

  // Ricerca per campi, non a parole libere: `album:` e `artist:` restringono
  // molto il campo prima ancora che tocchi a noi verificare.
  const q = encodeURIComponent(`album:${title} artist:${artist}`);
  const url = `https://api.spotify.com/v1/search?q=${q}&type=album&limit=10`;

  let res;
  try {
    res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${t.token}` } });
  } catch (e) {
    console.warn("spotify search (rete):", e && e.message);
    return riprova();
  }

  if (res.status === 401) {
    // Token invalidato prima della scadenza dichiarata: si butta la cache di
    // modulo, la prossima invocazione ne prende uno nuovo.
    tokenApp = { valore: null, scade: 0 };
    return riprova();
  }
  if (!res.ok) return riprova();

  const data = await res.json().catch(() => null);
  const items = data && data.albums && Array.isArray(data.albums.items) ? data.albums.items : [];

  let best = null;
  for (const it of items) {
    if (!it || !it.id) continue;
    const credito = (it.artists || []).map((a) => a.name).join(" ");
    const m = matchOk(credito, it.name, artist, title);
    if (m.ok && (!best || m.score > best.score)) best = { id: it.id, score: m.score };
  }
  if (!best) return nessuno();

  return ok(`https://open.spotify.com/album/${best.id}`);
}

// --- Apple Music: iTunes Search API (nessuna chiave) ---------------------
// E' la stessa API che risolve le copertine in api/cover.js, dove pero' si usa
// solo `artworkUrl100`. Nella stessa risposta c'e' gia' `collectionViewUrl`,
// cioe' la pagina Apple Music dell'album: qui e' quello che serve. La chiamata
// e' gratuita, senza chiave e senza quota, e avviene una volta sola per album
// — dopo di che la risposta arriva da album_links.
async function daApple(artist, title) {
  const term = encodeURIComponent(`${artist} ${title}`.trim());
  const url = `https://itunes.apple.com/search?term=${term}&entity=album&limit=5&media=music`;

  let res;
  try {
    res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  } catch (e) {
    console.warn("itunes (rete):", e && e.message);
    return riprova();
  }
  if (!res.ok) return riprova();

  const data = await res.json().catch(() => null);
  const results = data && Array.isArray(data.results) ? data.results : [];

  let best = null;
  for (const r of results) {
    if (!r || !r.collectionViewUrl) continue;
    const m = matchOk(r.artistName, r.collectionName, artist, title);
    if (m.ok && (!best || m.score > best.score)) best = { r, score: m.score };
  }
  if (!best) return nessuno();

  // Via il querystring di tracciamento (`?uo=4`): il link resta valido ed e'
  // leggibile se qualcuno lo copia.
  return ok(String(best.r.collectionViewUrl).split("?")[0]);
}

// --- YouTube Data API v3 -------------------------------------------------
// UNA chiamata per album, da cui escono DUE pulsanti: youtube.com e
// music.youtube.com condividono lo stesso video id. E' la fonte con la quota
// piu' stretta (~100 ricerche/giorno), quindi qui la cache non e' un lusso.
//
// La query cerca il disco intero ("full album"): su YouTube un album vive
// spesso come video unico caricato da un canale, e quelle due parole lo
// separano dai singoli estratti. I canali "- Topic" (generati da YouTube per
// il catalogo ufficiale) restano comunque fra i risultati.
//
// Il controllo di corrispondenza e' piu' morbido di quello di Spotify/Apple, e
// deve esserlo: il titolo di un video e' scritto a mano ("Gazzelle -
// Superbattito (Full Album) [HD]") e non passerebbe mai un confronto per
// insieme di parole. Si chiede che il titolo del video contenga TUTTE le
// parole del titolo dell'album, e che l'artista compaia nel titolo o nel nome
// del canale.
function contieneTutte(parole, testo) {
  if (!parole.length) return false;
  const insieme = new Set(tokens(normalize(testo)));
  return parole.every((p) => insieme.has(p));
}

/**
 * La quota YouTube si azzera a mezzanotte del Pacifico. Riprovare prima non
 * serve a niente (stesso 403), e riprovare il giorno dopo a caso sprecherebbe
 * mezza giornata di pulsanti mancanti.
 */
function prossimoResetQuota() {
  const ora = new Date();
  try {
    const parti = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .format(ora)
      .split(":")
      .map(Number);
    // Alcune versioni di ICU rendono mezzanotte come "24": % 24 la riporta a 0.
    const h = (parti[0] || 0) % 24;
    const m = parti[1] || 0;
    const s = parti[2] || 0;
    const mancantiMs = (24 * 3600 - (h * 3600 + m * 60 + s)) * 1000;
    return new Date(ora.getTime() + mancantiMs + 60000); // un minuto di margine
  } catch {
    // Fuso non disponibile: un'ora, si ritentera' comunque presto.
    return new Date(ora.getTime() + RIPROVA_BREVE_MS);
  }
}

async function daYoutube(artist, title) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return SPENTA;

  const q = encodeURIComponent(`${artist} ${title} full album`);
  const url =
    "https://www.googleapis.com/youtube/v3/search" +
    `?part=snippet&type=video&maxResults=5&q=${q}&key=${encodeURIComponent(key)}`;

  let res;
  try {
    res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  } catch (e) {
    console.warn("youtube (rete):", e && e.message);
    return riprova();
  }

  if (res.status === 403) {
    // 403 vuol dire due cose diverse: quota finita (transitorio, torna domani)
    // oppure chiave non valida / API non abilitata sul progetto Google
    // (permanente, ma non e' colpa dell'album). In nessuno dei due casi si
    // scrive "non trovato": si ritenta, solo con tempi diversi.
    const corpo = await res.text().catch(() => "");
    const quota = /quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(corpo);
    console.warn("youtube 403:", quota ? "quota esaurita" : corpo.slice(0, 200));
    return riprova(quota ? prossimoResetQuota() : undefined);
  }
  if (!res.ok) {
    const corpo = await res.text().catch(() => "");
    console.warn("youtube:", res.status, corpo.slice(0, 200));
    return riprova();
  }

  const data = await res.json().catch(() => null);
  const items = data && Array.isArray(data.items) ? data.items : [];

  const paroleTitolo = tokens(normalize(title));
  const paroleArtista = tokens(normalize(artist));

  for (const it of items) {
    const id = it && it.id && it.id.videoId;
    const sn = (it && it.snippet) || {};
    if (!id) continue;
    const titoloOk = contieneTutte(paroleTitolo, sn.title);
    const artistaOk =
      contieneTutte(paroleArtista, sn.title) || contieneTutte(paroleArtista, sn.channelTitle);
    if (titoloOk && artistaOk) return ok(`https://www.youtube.com/watch?v=${id}`);
  }
  return nessuno();
}

// --- cache Supabase (opzionale) ------------------------------------------
let avvisoCacheSpenta = false;

function makeSupabase() {
  const url = process.env.PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !createClient) {
    // Senza questo avviso la cache sparirebbe in silenzio, e la quota YouTube
    // con lei: nessun log, nessun segnale, e ogni apertura di scheda a bruciare
    // una ricerca.
    if (!avvisoCacheSpenta) {
      avvisoCacheSpenta = true;
      console.warn(
        "album_links: cache disattivata —",
        !url ? "manca PUBLIC_SUPABASE_URL" : "",
        !key ? "manca SUPABASE_SERVICE_ROLE_KEY" : "",
        !createClient ? "modulo @supabase/supabase-js non caricato" : ""
      );
    }
    return null;
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/** @returns {Promise<{stato:"ok"|"errore", righe:Map<string,object>}>} */
async function leggiCache(sb, aNorm, bNorm) {
  const { data, error } = await sb
    .from("album_links")
    .select("piattaforma, url, stato, riprova_dopo")
    .eq("artista_norm", aNorm)
    .eq("album_norm", bNorm);

  // supabase-js NON lancia sugli errori PostgREST: li restituisce in `error`.
  // Non guardarlo e' il difetto che ha tenuto in piedi per settimane il falso
  // problema "la cache copertine non scrive".
  if (error) {
    console.warn("album_links: lettura fallita —", error.message, error.code || "");
    return { stato: "errore", righe: new Map() };
  }
  const righe = new Map();
  for (const r of data || []) righe.set(r.piattaforma, r);
  return { stato: "ok", righe };
}

/** @returns {Promise<boolean>} true se le righe sono state scritte davvero. */
async function scriviCache(sb, aNorm, bNorm, esiti) {
  const righe = [];
  for (const [piattaforma, esito] of Object.entries(esiti)) {
    // Fonte non configurata: non si scrive niente. Vedi la nota su SPENTA.
    if (!esito || esito.stato === "spenta") continue;
    righe.push({
      artista_norm: aNorm,
      album_norm: bNorm,
      piattaforma,
      url: esito.url || null,
      stato: esito.stato,
      riprova_dopo: esito.riprovaDopo ? esito.riprovaDopo.toISOString() : null,
      aggiornato_il: new Date().toISOString(),
    });
  }
  if (!righe.length) return true;

  try {
    const { error } = await sb
      .from("album_links")
      .upsert(righe, { onConflict: "artista_norm,album_norm,piattaforma" });
    if (error) {
      console.warn("album_links: scrittura fallita —", error.message, error.code || "");
      return false;
    }
    return true;
  } catch (e) {
    console.warn("album_links: scrittura fallita (rete) —", e && e.message);
    return false;
  }
}

/**
 * Una riga in cache si riusa quando dice "ok", e si RISPETTA anche quando dice
 * di no: un "none" fresco o un "riprova" non ancora scaduto valgono come
 * risposta ("niente pulsante"), non come invito a richiamare l'API.
 */
function daRisolvere(riga) {
  if (!riga) return true;
  if (riga.stato === "ok" && riga.url) return false;
  if (riga.riprova_dopo && new Date(riga.riprova_dopo).getTime() > Date.now()) return false;
  return true;
}

const RISOLUTORI = { spotify: daSpotify, apple: daApple, youtube: daYoutube };

// --- handler -------------------------------------------------------------
export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    return res.status(200).send("");
  }
  if (req.method !== "GET") return json(res, 405, { error: "Metodo non consentito" });

  const params = req.query || {};
  const artist = String(params.artist || "").trim();
  const title = String(params.title || "").trim();
  if (!artist || !title || artist.length > 300 || title.length > 300) {
    return json(res, 400, { error: "Parametri 'artist' e 'title' obbligatori" });
  }

  const aNorm = normalize(artist);
  const bNorm = normalize(title);
  if (!aNorm || !bNorm) {
    return json(res, 200, { links: [], cached: false, cache: "off" });
  }

  const sb = makeSupabase();
  // `cache` racconta nella risposta che fine ha fatto la cache, cosi' si
  // diagnostica dal pannello Rete del browser senza accedere a nessuna
  // dashboard: off | hit | parziale | miss | errore-lettura | errore-scrittura.
  let cache = sb ? "miss" : "off";

  // 1) cache
  let righe = new Map();
  if (sb) {
    try {
      const esito = await leggiCache(sb, aNorm, bNorm);
      if (esito.stato === "errore") cache = "errore-lettura";
      righe = esito.righe;
    } catch (e) {
      console.warn("album_links: lettura fallita (rete) —", e && e.message);
      cache = "errore-lettura";
    }
  }

  // 2) si risolve SOLO cio' che manca, e le fonti partono insieme: sono tre
  // servizi indipendenti, metterli in fila vorrebbe dire sommare tre attese
  // invece di aspettare la piu' lenta.
  const mancanti = PIATTAFORME.filter((p) => daRisolvere(righe.get(p)));
  if (cache !== "errore-lettura" && sb) {
    if (!mancanti.length) cache = "hit";
    else if (mancanti.length < PIATTAFORME.length) cache = "parziale";
  }

  const esiti = {};
  if (mancanti.length) {
    const risolti = await Promise.all(
      mancanti.map((p) =>
        RISOLUTORI[p](artist, title).catch((e) => {
          console.warn(`links ${p}: eccezione —`, e && e.message);
          return riprova();
        })
      )
    );
    mancanti.forEach((p, i) => {
      esiti[p] = risolti[i];
      // La riga appena risolta prende il posto di quella in cache, cosi' la
      // risposta si costruisce da un'unica fonte di verita'.
      righe.set(p, {
        piattaforma: p,
        url: risolti[i].url || null,
        stato: risolti[i].stato,
        riprova_dopo: risolti[i].riprovaDopo ? risolti[i].riprovaDopo.toISOString() : null,
      });
    });

    // 3) salva gli esiti (anche quelli negativi: e' il punto della cache)
    if (sb) {
      const scritta = await scriviCache(sb, aNorm, bNorm, esiti);
      if (!scritta && cache !== "errore-lettura") cache = "errore-scrittura";
    }
  }

  // 4) risposta: solo i link buoni. Chi non ha un match non compare — il
  // client nasconde il pulsante invece di mostrare un link rotto.
  const urlDi = (p) => {
    const r = righe.get(p);
    return r && r.stato === "ok" && r.url ? r.url : null;
  };

  const links = [];
  const spotify = urlDi("spotify");
  if (spotify) links.push({ id: "spotify", url: spotify });

  const apple = urlDi("apple");
  if (apple) links.push({ id: "apple", url: apple });

  // Un solo video id, due pulsanti: e' il motivo per cui la chiamata a YouTube
  // e' una sola. L'ordine (prima Music, poi YouTube) e' quello di
  // src/data/streaming.js.
  const yt = urlDi("youtube");
  if (yt) {
    const id = /[?&]v=([A-Za-z0-9_-]{6,})/.exec(yt);
    if (id) links.push({ id: "ytmusic", url: `https://music.youtube.com/watch?v=${id[1]}` });
    links.push({ id: "youtube", url: yt });
  }

  // Se qualcosa e' rimasto in "riprova" la risposta non va congelata nelle
  // cache HTTP: domani quel pulsante potrebbe esserci.
  const inSospeso = PIATTAFORME.some((p) => {
    const r = righe.get(p);
    return r && r.stato === "riprova";
  });

  return json(
    res,
    200,
    { links, cached: !mancanti.length, cache },
    { "Cache-Control": inSospeso ? "no-store" : "public, max-age=604800" }
  );
}
