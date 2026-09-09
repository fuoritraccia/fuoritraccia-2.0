// Versione Vercel di netlify/functions/cover.js. Stessa logica, involucro
// diverso (export default handler(req, res)). Le due copie sono volutamente
// duplicate: netlify/functions/*.js e' CommonJS dentro un package
// "type": "module", quindi non e' importabile da un file ESM in api/.
// Se tocchi la logica, replicala nell'altra copia.
//
// Risolutore copertine album. Il modello IA NON genera mai URL di immagini:
// produce solo artista + titolo, e la copertina si risolve qui, server-side.
//
// Flusso: cache Supabase -> iTunes Search API -> MusicBrainz + Cover Art Archive.
// Il matching e' severo: se nessun candidato supera la soglia di similarita',
// si restituisce null (una copertina sbagliata e' peggio di nessuna copertina).

let createClient;
async function loadSupabase() {
  if (createClient) return createClient;
  try {
    ({ createClient } = await import("@supabase/supabase-js"));
  } catch {
    /* cache resta disattivata */
  }
  return createClient;
}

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
  const titleOk =
    ct === wt ||
    tDice >= TITLE_MIN ||
    (wtT.length >= 2 && allTokensIn(wtT, ctT) && allTokensIn(ctT, wtT));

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

  for (const g of ranked.slice(0, 3)) {
    const found = await coverArtExists(g.id);
    if (found) return found;
  }
  return null;
}

// --- cache Supabase (opzionale) ----------------------------------------
function makeSupabase() {
  const url = process.env.PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !createClient) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function readCache(sb, aNorm, bNorm) {
  const { data, error } = await sb
    .from("cover_cache")
    .select("cover_url, fonte, aggiornato_il")
    .eq("artista_norm", aNorm)
    .eq("album_norm", bNorm)
    .maybeSingle();
  if (error || !data) return null;

  if (data.cover_url) {
    return { cover_url: data.cover_url, source: data.fonte || "cache" };
  }
  // negativo: valido solo se piu' recente della TTL
  const ageMs = Date.now() - new Date(data.aggiornato_il).getTime();
  if (ageMs < NEGATIVE_TTL_DAYS * 24 * 60 * 60 * 1000) {
    return { cover_url: null, source: data.fonte || "none" };
  }
  return null; // negativo scaduto: si riprova
}

async function writeCache(sb, aNorm, bNorm, coverUrl, source) {
  try {
    await sb.from("cover_cache").upsert(
      {
        artista_norm: aNorm,
        album_norm: bNorm,
        cover_url: coverUrl || null,
        fonte: source,
        aggiornato_il: new Date().toISOString(),
      },
      { onConflict: "artista_norm,album_norm" }
    );
  } catch (e) {
    console.warn("cover_cache write fallita:", e && e.message);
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
  if (!aNorm || !bNorm) return json(res, 200, { cover_url: null, source: "none", cached: false });

  await loadSupabase();
  const sb = makeSupabase();

  // 1) cache
  if (sb) {
    try {
      const hit = await readCache(sb, aNorm, bNorm);
      if (hit) {
        return json(
          res,
          200,
          { ...hit, cached: true },
          { "Cache-Control": hit.cover_url ? "public, max-age=604800" : "public, max-age=86400" }
        );
      }
    } catch (e) {
      console.warn("cover_cache read fallita:", e && e.message);
    }
  }

  // 2) iTunes, 3) MusicBrainz + Cover Art Archive
  let coverUrl = null;
  let source = "none";
  try {
    coverUrl = await fromItunes(artist, title);
    if (coverUrl) source = "itunes";
  } catch {
    /* ignora, prova il fallback */
  }
  if (!coverUrl) {
    try {
      coverUrl = await fromMusicBrainz(artist, title);
      if (coverUrl) source = "musicbrainz";
    } catch {
      /* ignora */
    }
  }

  // 4) salva l'esito (anche negativo)
  if (sb) await writeCache(sb, aNorm, bNorm, coverUrl, source);

  return json(
    res,
    200,
    { cover_url: coverUrl, source, cached: false },
    { "Cache-Control": coverUrl ? "public, max-age=604800" : "public, max-age=86400" }
  );
}
