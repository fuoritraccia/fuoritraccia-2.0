// Importazione del catalogo album — a fasi, riavviabile, senza dipendenze.
//
//   node scripts/catalog/import.mjs --stage discover   # elenca album da Last.fm (per tag della tassonomia)
//   node scripts/catalog/import.mjs --stage tags       # scarica i tag di ogni album (Last.fm)
//   node scripts/catalog/import.mjs --stage years      # anno e ID MusicBrainz (lento: 1 richiesta/secondo)
//   node scripts/catalog/import.mjs --stage remap      # tag grezzi -> tag curati -> punteggi mood
//   node scripts/catalog/import.mjs --stage all
//
// Opzioni: --pages 4 (pagine da 50 per ogni tag) · --max 20000 (tetto album)
//          --budget-min 320 (si ferma da solo dopo N minuti; rilanciandolo riprende)
//
// Variabili d'ambiente (in GitHub: Secrets del repository):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LASTFM_API_KEY, CONTACT_EMAIL
// Solo per i test:  LASTFM_BASE, MB_BASE, REST_PREFIX, FAST=1

import { TAGS } from "../taxonomy/taxonomy.mjs";
import { normalize } from "../../src/lib/normalize.js";

const env = process.env;
const need = (k) => { if (!env[k]) { console.error(`Manca la variabile ${k}`); process.exit(2); } return env[k]; };
const arg = (name, def) => { const i = process.argv.indexOf("--" + name); return i > -1 ? process.argv[i + 1] : def; };

const STAGE = arg("stage", "all");
const PAGES = Number(arg("pages", 4));
const MAX_ALBUMS = Number(arg("max", 20000));
const BUDGET_MS = Number(arg("budget-min", 320)) * 60_000;
const STARTED = Date.now();
const timeLeft = () => BUDGET_MS - (Date.now() - STARTED);

const SB = need("SUPABASE_URL").replace(/\/$/, "") + (env.REST_PREFIX ?? "/rest/v1");
const KEY = need("SUPABASE_SERVICE_ROLE_KEY");
const LASTFM = env.LASTFM_BASE || "https://ws.audioscrobbler.com/2.0/";
const LFM_KEY = need("LASTFM_API_KEY");
const MB = env.MB_BASE || "https://musicbrainz.org/ws/2";
const UA = `FuoriTraccia/1.0 ( ${need("CONTACT_EMAIL")} )`;

// Toglie dal titolo mostrato i suffissi tra parentesi tipo "(Deluxe Edition)" o "[2011 Remaster]".
// La chiave di confronto (normalize) li ignora comunque: questo serve solo all'aspetto.
const EDITION_SUFFIX = /\s*[\(\[][^)\]]*\b(remaster(?:ed)?|deluxe|edition|anniversary|expanded|bonus|reissue|mono|stereo|explicit)\b[^)\]]*[\)\]]\s*$/i;
const cleanTitle = (t) => {
  let c = t;
  for (let i = 0; i < 3; i++) { const n = c.replace(EDITION_SUFFIX, "").trim(); if (n === c) break; c = n; }
  return c || t;
};
const SKIP_ARTISTS = new Set(["various artists", "various", "va", "soundtrack"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, env.FAST ? 1 : ms));

// --- HTTP con ritmo e nuovi tentativi ------------------------------------
let lastCall = { lfm: 0, mb: 0 };
async function paced(kind, gapMs) {
  const wait = lastCall[kind] + gapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall[kind] = Date.now();
}

async function getJson(kind, url, gapMs, headers = {}) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    await paced(kind, gapMs);
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers } });
      if (res.status === 429 || res.status === 503 || res.status >= 500) {
        const retry = Number(res.headers.get("retry-after")) || attempt * 5;
        console.warn(`  ${kind}: HTTP ${res.status}, riprovo tra ${retry}s (tentativo ${attempt}/5)`);
        await sleep(retry * 1000);
        continue;
      }
      const data = await res.json().catch(() => null);
      if (kind === "lfm" && [11, 16, 29].includes(data?.error)) { // servizio occupato / limite richieste
        console.warn(`  lfm: errore temporaneo ${data.error}, riprovo (${attempt}/5)`);
        await sleep(attempt * 5000);
        continue;
      }
      return { status: res.status, data };
    } catch (err) {
      console.warn(`  ${kind}: ${err.message}, riprovo (${attempt}/5)`);
      await sleep(attempt * 3000);
    }
  }
  return { status: 0, data: null };
}

const lfm = (params) =>
  getJson("lfm", `${LASTFM}?${new URLSearchParams({ ...params, api_key: LFM_KEY, format: "json" })}`, 260);

async function sb(path, { method = "GET", body, prefer, headers = {} } = {}) {
  const res = await fetch(SB + path, {
    method,
    headers: {
      // le chiavi nuove "sb_secret_..." vanno solo in apikey; quelle vecchie (JWT) anche in Authorization
      apikey: KEY, ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }), "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}), ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}
const must = (r, what) => {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
};

// --- Fase 1: scoperta ------------------------------------------------------
async function discover() {
  console.log(`\n== DISCOVER · fino a ${PAGES} pagine per tag, tetto ${MAX_ALBUMS} album ==`);
  const names = [...new Set(TAGS.flatMap((t) => [t.slug, t.slug.replace(/-/g, " ")]))];
  const seen = new Set();
  let batch = [];
  let inserted = 0;

  async function flush() {
    if (!batch.length) return;
    must(await sb("/albums?on_conflict=artist_norm,title_norm", {
      method: "POST", body: batch, prefer: "resolution=ignore-duplicates,return=minimal",
    }), "inserimento album");
    inserted += batch.length;
    batch = [];
  }

  for (const [i, name] of names.entries()) {
    if (timeLeft() < 60_000) { console.log("Tempo a disposizione finito: mi fermo."); break; }
    for (let page = 1; page <= PAGES; page++) {
      const { data } = await lfm({ method: "tag.gettopalbums", tag: name, limit: 50, page });
      const list = data?.albums?.album;
      if (!Array.isArray(list) || list.length === 0) break;
      for (const a of list) {
        const title = cleanTitle(String(a.name || "").trim());
        const artist = String(a.artist?.name || "").trim();
        const tn = normalize(title), an = normalize(artist);
        if (!tn || !an || title.length > 200 || artist.length > 200 || SKIP_ARTISTS.has(an)) continue;
        const key = an + "|" + tn;
        if (seen.has(key)) continue;
        seen.add(key);
        batch.push({ title, artist, title_norm: tn, artist_norm: an });
      }
      if (batch.length >= 500) await flush();
      if (seen.size >= MAX_ALBUMS) break;
    }
    if ((i + 1) % 20 === 0) console.log(`  ${i + 1}/${names.length} tag · ${seen.size} album distinti trovati`);
    if (seen.size >= MAX_ALBUMS) { console.log("Tetto raggiunto."); break; }
  }
  await flush();
  console.log(`Discover finito: ${seen.size} album distinti visti (i già presenti vengono ignorati).`);
}

// --- Fase 2: tag e popolarità ---------------------------------------------
async function tags() {
  console.log("\n== TAGS · tag e ascoltatori da Last.fm ==");
  let done = 0, nf = 0;
  while (timeLeft() > 30_000) {
    const rows = must(await sb("/albums?tags_fetched_at=is.null&select=id,title,artist&order=created_at.asc&limit=50"), "coda tag");
    if (!rows.length) { console.log("Nessun album in attesa di tag."); break; }
    for (const al of rows) {
      if (timeLeft() < 30_000) break;
      const top = await lfm({ method: "album.gettoptags", artist: al.artist, album: al.title, autocorrect: 1 });
      if (top.status === 0) continue; // errore di rete: lo riprovo alla prossima corsa
      const notFound = top.data?.error === 6;
      const raw = (top.data?.toptags?.tag || [])
        .map((t) => ({ album_id: al.id, raw_tag: String(t.name || "").toLowerCase().trim(), count: Number(t.count) || 0, source: "lastfm" }))
        .filter((t) => t.raw_tag && t.raw_tag.length <= 60)
        .slice(0, 30);

      let listeners = null;
      if (!notFound) {
        const info = await lfm({ method: "album.getinfo", artist: al.artist, album: al.title, autocorrect: 1 });
        listeners = Number(info.data?.album?.listeners) || null;
      }
      if (raw.length) {
        must(await sb("/album_raw_tags?on_conflict=album_id,raw_tag", {
          method: "POST", body: raw, prefer: "resolution=merge-duplicates,return=minimal",
        }), "salvataggio tag");
      }
      must(await sb(`/albums?id=eq.${al.id}`, {
        method: "PATCH", prefer: "return=minimal",
        body: { tags_fetched_at: new Date().toISOString(), ...(listeners ? { lastfm_listeners: listeners } : {}) },
      }), "aggiornamento album");
      done++; if (notFound) nf++;
      if (done % 200 === 0) console.log(`  ${done} album elaborati (${nf} non trovati su Last.fm)`);
    }
  }
  console.log(`Tags finito: ${done} album elaborati, ${nf} non trovati su Last.fm.`);
}

// --- Fase 3: anno e ID MusicBrainz ----------------------------------------
const lucene = (s) => String(s).replace(/(["\\])/g, "\\$1");
async function years() {
  console.log("\n== YEARS · anno e ID da MusicBrainz (1 richiesta/secondo) ==");
  let done = 0, found = 0;
  while (timeLeft() > 30_000) {
    const rows = must(await sb("/albums?mb_checked_at=is.null&select=id,title,artist,title_norm,artist_norm&order=lastfm_listeners.desc.nullslast&limit=25"), "coda anni");
    if (!rows.length) { console.log("Nessun album da controllare."); break; }
    for (const al of rows) {
      if (timeLeft() < 30_000) break;
      const q = `releasegroup:"${lucene(cleanTitle(al.title))}" AND artist:"${lucene(al.artist)}"`;
      const r = await getJson("mb", `${MB}/release-group?${new URLSearchParams({ query: q, fmt: "json", limit: "5" })}`, 1100);
      if (r.status === 0) continue; // rete: riprovo alla prossima corsa
      const hit = (r.data?.["release-groups"] || []).find(
        (g) => Number(g.score) >= 90 && normalize(g.title) === al.title_norm
      );
      const patch = { mb_checked_at: new Date().toISOString() };
      if (hit) {
        const y = parseInt(String(hit["first-release-date"] || "").slice(0, 4), 10);
        if (y >= 1860 && y <= 2100) patch.year = y;
        patch.mb_release_group_id = hit.id;
      }
      let res = await sb(`/albums?id=eq.${al.id}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      if (!res.ok && res.status === 409 && patch.mb_release_group_id) {
        // lo stesso ID MusicBrainz è già di un altro album (edizioni diverse): teniamo solo l'anno
        delete patch.mb_release_group_id;
        res = await sb(`/albums?id=eq.${al.id}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      }
      must(res, "aggiornamento anno");
      done++; if (hit) found++;
      if (done % 100 === 0) console.log(`  ${done} controllati, ${found} trovati`);
    }
  }
  console.log(`Years finito: ${done} controllati, ${found} con corrispondenza.`);
}

// --- Fase 4: mappatura e punteggi ------------------------------------------
async function remap() {
  console.log("\n== REMAP · tag grezzi -> tag curati -> punteggi mood ==");
  const n = must(await sb("/rpc/remap_album_tags", { method: "POST", body: {} }), "rimappatura");
  console.log(`  ${n} collegamenti album-tag creati`);
  must(await sb("/rpc/refresh_album_mood_scores", { method: "POST", body: {} }), "aggiornamento punteggi");
  console.log("  punteggi mood aggiornati");
  const s = await sb("/catalog_stats?select=*");
  if (s.ok) console.log("  stato catalogo:", JSON.stringify(s.data[0]));
}

const stages = { discover, tags, years, remap };
const run = STAGE === "all" ? ["discover", "tags", "years", "remap"] : [STAGE];
for (const s of run) {
  if (!stages[s]) { console.error(`Fase sconosciuta: ${s}`); process.exit(2); }
  await stages[s]();
}
if (STAGE !== "all" && STAGE !== "remap") console.log("\nSuggerimento: finite le fasi, lancia anche 'remap' per aggiornare i punteggi mood.");
