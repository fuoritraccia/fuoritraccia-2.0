// Versione Vercel di netlify/functions/cover.js. Stessa logica, involucro
// diverso (export default handler(req, res)). Le due copie sono volutamente
// duplicate: netlify/functions/*.js e' CommonJS dentro un package
// "type": "module", quindi non e' importabile da un file ESM in api/.
// Se tocchi la logica, replicala nell'altra copia.
//
// Risolutore copertine album. Il modello IA NON genera mai URL di immagini:
// produce solo artista + titolo, e la copertina si risolve qui, server-side.
//
// Flusso: cache Supabase -> poi iTunes, Cover Art Archive e Last.fm chiamate
// IN PARALLELO. La priorita' resta per fonte, non per chi risponde prima:
// iTunes -> Cover Art Archive -> Last.fm. Il matching e' severo: se nessun
// candidato supera la soglia di similarita' si restituisce null (una
// copertina sbagliata e' peggio di nessuna copertina).

// Import STATICO, non dinamico: @vercel/nft traccia le dipendenze al build, e
// un `await import()` puo' sfuggirgli. Se il modulo non finisce nel bundle,
// `createClient` resta undefined e la cache si spegne in silenzio — era il
// sospetto principale sul perche' le copertine non si cachassero su Vercel.
import { createClient } from "@supabase/supabase-js";

// --- soglie di similarita' (Dice sui bigrammi, 0..1) ---
const ARTIST_MIN = 0.85;
const TITLE_MIN = 0.85;
// --- i "non trovato" in cache vengono riprovati dopo questo intervallo ---
const NEGATIVE_TTL_DAYS = 30;

const UA = "FuoriTracciaApp/1.0 (+https://fuoritraccia.com)";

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, opts = {}, ms = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// --- normalizzazione severa di artista / titolo ---------------------------
const EDITION_NOISE =
  /\b(remaster(ed)?|deluxe( edition)?|expanded( edition)?|anniversary( edition)?|super deluxe|special edition|collector'?s edition|bonus track version|bonus tracks?|mono version|stereo version|mono|stereo|the remasters|reissue|explicit|clean|single|e\.?p\.?)\b/g;

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accenti
    .replace(/\s*[\(\[][^)\]]*[\)\]]/g, " ") // (…) […]
    .replace(/\s+-\s+(single|ep|e\.p\.)\b.*$/i, " ") // "- Single", "- EP"
    .replace(EDITION_NOISE, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+/, "") // articolo iniziale
    .trim();
}

// --- Sorensen-Dice sui bigrammi ------------------------------------------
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

/** Tetto complessivo della risoluzione di una copertina. Sotto il limite di
 *  esecuzione della piattaforma, cosi' la funzione risponde SEMPRE: una
 *  risposta "non trovata" vale piu' di una funzione uccisa, perche' il client
 *  mostra il placeholder invece di restare in attesa. */
const RISOLUZIONE_BUDGET_MS = 7000;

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

  // Titolo: piu' severo. Oltre alla similarita', accetta solo se i due titoli
  // hanno lo stesso insieme di parole (>= 2 parole), cosi' "Blue" non pesca
  // "Blue Train" e "OK Computer" non pesca "OK Computer OKNOTOK".
  const wtT = tokens(wt);
  const ctT = tokens(ct);

  // Terzo criterio: il titolo chiesto combacia con la CODA di quello del
  // candidato. Serve ai prefissi di catalogo, che sono la ragione per cui
  // iTunes (la fonte veloce) mancava dischi che aveva eccome: su Apple Music
  // il disco si chiama "Ambient 1: Music for Airports" mentre noi chiediamo
  // "Music for Airports". Dice va sotto soglia e il controllo mutuo delle
  // parole fallisce, perche' le parole in piu' stanno nel candidato.
  //
  // La POSIZIONE e' tutto, ed e' il motivo per cui questo criterio non
  // allarga il buco che il controllo mutuo protegge apposta: "OK Computer"
  // NON deve pescare "OK Computer OKNOTOK", dove le parole in piu' sono un
  // SUFFISSO. Qui si accetta solo quando le parole chieste sono le ULTIME del
  // candidato, cioe' quando davanti c'e' un prefisso e non dietro una coda.
  const codaOk =
    wtT.length >= 2 &&
    ctT.length > wtT.length &&
    wtT.every((w, k) => ctT[ctT.length - wtT.length + k] === w);

  const titleOk =
    ct === wt ||
    tDice >= TITLE_MIN ||
    (wtT.length >= 2 && allTokensIn(wtT, ctT) && allTokensIn(ctT, wtT)) ||
    codaOk;

  return {
    aScore: artistOk ? Math.max(aDice, ARTIST_MIN) : aDice,
    tScore: titleOk ? Math.max(tDice, TITLE_MIN) : tDice,
    ok: artistOk && titleOk,
  };
}

// --- fonte 1: iTunes Search API (nessuna chiave) ------------------------
async function fromItunes(artist, title) {
  const term = encodeURIComponent(`${artist} ${title}`.trim());
  const url = `https://itunes.apple.com/search?term=${term}&entity=album&limit=5&media=music`;
  let data;
  try {
    const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  }
  const results = Array.isArray(data && data.results) ? data.results : [];
  let best = null;
  for (const r of results) {
    const m = matchOk(r.artistName, r.collectionName, artist, title);
    if (m.ok && (!best || m.aScore + m.tScore > best.score)) {
      best = { r, score: m.aScore + m.tScore };
    }
  }
  if (!best) return null;
  const art = best.r.artworkUrl100 || best.r.artworkUrl60 || "";
  if (!art) return null;
  // 100x100 -> 600x600 (mantiene eventuale suffisso "bb" e l'estensione)
  const upscaled = art.replace(/\/\d+x\d+([a-z]*)\.(jpg|jpeg|png)/i, "/600x600$1.$2");
  return upscaled || null;
}

// --- fonte 2: MusicBrainz release-group + Cover Art Archive -------------
function mbQuoted(s) {
  return String(s || "").replace(/["\\]/g, " ").trim();
}

async function coverArtExists(mbid) {
  const url = `https://coverartarchive.org/release-group/${mbid}/front-500`;
  try {
    const res = await fetchWithTimeout(url, {
      method: "HEAD",
      redirect: "follow",
      headers: { "User-Agent": UA },
    });
    return res.ok ? url : null;
  } catch {
    return null;
  }
}

async function fromMusicBrainz(artist, title) {
  // MusicBrainz chiede <= 1 richiesta/secondo e uno User-Agent identificativo.
  // Qui c'e' 1 chiamata per invocazione: jitter per non sincronizzare i burst.
  // Resta anche ora che le fonti partono in parallelo — pesa solo su questo
  // ramo, ed e' l'unica cosa che ci separa da un blocco lato MusicBrainz.
  await sleep(300 + Math.floor(Math.random() * 400));

  const q = `artist:"${mbQuoted(artist)}" AND releasegroup:"${mbQuoted(title)}"`;
  const url = `https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(q)}&fmt=json&limit=5`;
  let data;
  try {
    let res = await fetchWithTimeout(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    // MusicBrainz e' spesso occupato (503) o rate-limita (429): un solo retry
    // dopo ~1.3s, coerente col limite di 1 richiesta/secondo.
    if (res.status === 503 || res.status === 429) {
      await sleep(1300);
      res = await fetchWithTimeout(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
      });
    }
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  }

  const groups = Array.isArray(data && data["release-groups"]) ? data["release-groups"] : [];
  const ranked = [];
  for (const g of groups) {
    const credited = (g["artist-credit"] || []).map((c) => c.name).join(" ");
    const m = matchOk(credited, g.title, artist, title);
    if (m.ok) ranked.push({ id: g.id, score: m.aScore + m.tScore });
  }
  ranked.sort((a, b) => b.score - a.score);

  // I candidati migliori si controllano INSIEME: erano fino a 3 round-trip in
  // fila. La classifica per punteggio resta quella che decide — `esiti` ha lo
  // stesso ordine di `top`, quindi si prende il primo che esiste davvero.
  const top = ranked.slice(0, 3);
  if (!top.length) return null;
  const esiti = await Promise.all(top.map((g) => coverArtExists(g.id)));
  for (const found of esiti) {
    if (found) return found;
  }
  return null;
}

// --- fonte 3: Last.fm album.getinfo (chiave statica) --------------------
// Tre particolarita' da gestire:
//  - l'album inesistente torna 404 con {error:6} nel corpo;
//  - gli album senza copertina tornano stringhe vuote (in passato una stella
//    segnaposto, che filtriamo lo stesso: e' un URL unico e riconoscibile);
//  - le URL dell'API sono ferme a 300x300, ma il CDN ridimensiona su
//    richiesta, quindi si porta il segmento a 600x600 come per iTunes.
const LASTFM_PLACEHOLDER = /2a96cbd8b46e442fc41c2b86b821562f/;

async function fromLastfm(artist, title) {
  const key = process.env.LASTFM_API_KEY;
  if (!key) return null;

  const url =
    "https://ws.audioscrobbler.com/2.0/?method=album.getinfo" +
    `&api_key=${encodeURIComponent(key)}` +
    `&artist=${encodeURIComponent(artist)}` +
    `&album=${encodeURIComponent(title)}` +
    "&autocorrect=1&format=json";

  let data;
  try {
    const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  }

  const al = data && data.album;
  if (!al || data.error) return null;

  // `autocorrect=1` lascia correggere il nome a Last.fm, ma il verdetto resta
  // il nostro: stessa soglia severa delle altre fonti.
  const m = matchOk(al.artist, al.name, artist, title);
  if (!m.ok) return null;

  const bySize = {};
  for (const img of Array.isArray(al.image) ? al.image : []) {
    if (img && img["#text"]) bySize[img.size || "originale"] = img["#text"];
  }
  const art =
    bySize.mega || bySize.extralarge || bySize.originale || bySize.large || "";
  if (!art || LASTFM_PLACEHOLDER.test(art)) return null;

  // .../i/u/300x300/<hash>.jpg -> .../i/u/600x600/<hash>.jpg
  return art.replace(/\/i\/u\/[^/]+\//, "/i/u/600x600/");
}

// --- cache Supabase (opzionale) ----------------------------------------
let avvisoCacheSpenta = false;

function makeSupabase() {
  const url = process.env.PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !createClient) {
    // Senza questo avviso la cache spariva in silenzio: nessun log, nessun
    // segnale nella risposta, e ogni copertina veniva ricercata da capo a
    // ogni visita senza che niente lo dicesse.
    if (!avvisoCacheSpenta) {
      avvisoCacheSpenta = true;
      console.warn(
        "cover_cache: disattivata —",
        !url ? "manca PUBLIC_SUPABASE_URL" : "",
        !key ? "manca SUPABASE_SERVICE_ROLE_KEY" : "",
        !createClient ? "modulo @supabase/supabase-js non caricato" : ""
      );
    }
    return null;
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * @returns {{stato:"hit"|"miss"|"errore", cover_url?:string|null, source?:string}}
 */
async function readCache(sb, aNorm, bNorm) {
  const { data, error } = await sb
    .from("cover_cache")
    .select("cover_url, fonte, aggiornato_il")
    .eq("artista_norm", aNorm)
    .eq("album_norm", bNorm)
    .maybeSingle();

  // supabase-js NON lancia sugli errori PostgREST: li restituisce in `error`.
  // Non guardarlo era il difetto vero: un permesso negato o uno schema non
  // trovato passavano invisibili e la cache sembrava solo "sempre vuota".
  if (error) {
    console.warn("cover_cache: lettura fallita —", error.message, error.code || "");
    return { stato: "errore" };
  }
  if (!data) return { stato: "miss" };

  if (data.cover_url) {
    return { stato: "hit", cover_url: data.cover_url, source: data.fonte || "cache" };
  }
  // negativo: valido solo se piu' recente della TTL
  const ageMs = Date.now() - new Date(data.aggiornato_il).getTime();
  if (ageMs < NEGATIVE_TTL_DAYS * 24 * 60 * 60 * 1000) {
    return { stato: "hit", cover_url: null, source: data.fonte || "none" };
  }
  return { stato: "miss" }; // negativo scaduto: si riprova
}

/** @returns {Promise<boolean>} true se la riga e' stata scritta davvero. */
async function writeCache(sb, aNorm, bNorm, coverUrl, source) {
  try {
    const { error } = await sb.from("cover_cache").upsert(
      {
        artista_norm: aNorm,
        album_norm: bNorm,
        cover_url: coverUrl || null,
        fonte: source,
        aggiornato_il: new Date().toISOString(),
      },
      { onConflict: "artista_norm,album_norm" }
    );
    if (error) {
      console.warn("cover_cache: scrittura fallita —", error.message, error.code || "");
      return false;
    }
    return true;
  } catch (e) {
    console.warn("cover_cache: scrittura fallita (rete) —", e && e.message);
    return false;
  }
}

// --- handler ----------------------------------------------------------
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
    return json(res, 200, { cover_url: null, source: "none", cached: false, cache: "off" });
  }

  const sb = makeSupabase();

  // `cache` racconta nella risposta che fine ha fatto la cache, cosi' si
  // diagnostica dal pannello Rete del browser senza accesso a nessuna
  // dashboard: off | hit | miss | errore-lettura | errore-scrittura.
  let cache = sb ? "miss" : "off";

  // 1) cache
  if (sb) {
    try {
      const esito = await readCache(sb, aNorm, bNorm);
      if (esito.stato === "errore") {
        cache = "errore-lettura";
      } else if (esito.stato === "hit") {
        return json(
          res,
          200,
          { cover_url: esito.cover_url, source: esito.source, cached: true, cache: "hit" },
          {
            "Cache-Control": esito.cover_url
              ? "public, max-age=604800"
              : "public, max-age=86400",
          }
        );
      }
    } catch (e) {
      console.warn("cover_cache: lettura fallita (rete) —", e && e.message);
      cache = "errore-lettura";
    }
  }

  // 2) le tre fonti partono INSIEME. La priorita' resta per fonte, non per
  // chi risponde prima: iTunes ha le immagini piu' pulite e di risoluzione
  // piu' costante, Cover Art Archive e' la seconda scelta, Last.fm copre i
  // buchi che le prime due non trovano. Il caso peggiore passa dalla somma
  // delle tre attese al massimo fra le tre; il caso migliore (iTunes, di gran
  // lunga il piu' frequente) resta identico, perche' si esce senza aspettare
  // le altre. `safe` serve a questo: le promesse abbandonate sono gia'
  // intercettate e non diventano rejection non gestite.
  const safe = (p) => p.catch(() => null);
  const tentativi = [
    { nome: "itunes", p: safe(fromItunes(artist, title)) },
    { nome: "musicbrainz", p: safe(fromMusicBrainz(artist, title)) },
    { nome: "lastfm", p: safe(fromLastfm(artist, title)) },
  ];

  // Tetto complessivo. Le tre fonti partono insieme ma si ASPETTANO in ordine
  // di priorita', quindi quando iTunes non trova niente si finisce ad
  // aspettare MusicBrainz, che ha una pausa di cortesia, un retry da 1,3s e i
  // controlli su archive.org (1-1,8s l'uno). Sommati sfondano il limite di
  // esecuzione della piattaforma, la funzione viene uccisa e il client non
  // riceve NIENTE: e' il motivo per cui le copertine "spesso non compaiono",
  // su Scopri come in Collezione (dove le righe senza `cover_url` salvata
  // ricadono qui). Meglio rispondere "non trovata" in tempo che non
  // rispondere affatto: il placeholder compare subito invece di uno scheletro
  // che gira per sempre.
  const SCADUTO = Symbol("scaduto");
  let scaduto = false;
  const orologio = new Promise((r) =>
    setTimeout(() => {
      scaduto = true;
      r(SCADUTO);
    }, RISOLUZIONE_BUDGET_MS)
  );

  let coverUrl = null;
  let source = "none";
  for (const t of tentativi) {
    const url = await Promise.race([t.p, orologio]);
    if (url === SCADUTO) break;
    if (url) {
      coverUrl = url;
      source = t.nome;
      break;
    }
  }

  // 3) salva l'esito (anche negativo)
  // MA non quando si e' scaduto il tempo senza trovare niente: quello non e'
  // un "cercato e non trovato", e' un "non si e' fatto in tempo a cercare".
  // Scriverlo in cache marcherebbe il disco come senza copertina per trenta
  // giorni per colpa di una lentezza di un momento.
  const esitoAttendibile = Boolean(coverUrl) || !scaduto;
  if (sb && esitoAttendibile) {
    const scritta = await writeCache(sb, aNorm, bNorm, coverUrl, source);
    if (!scritta && cache === "miss") cache = "errore-scrittura";
  }
  if (scaduto && !coverUrl) cache = "scaduto";

  return json(
    res,
    200,
    { cover_url: coverUrl, source, cached: false, cache },
    { "Cache-Control": coverUrl ? "public, max-age=604800" : "public, max-age=86400" }
  );
}
