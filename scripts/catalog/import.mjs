// Importazione del catalogo album — a fasi, riavviabile, senza dipendenze e SENZA chiavi API.
// Sorgenti gratuite: MusicBrainz (album, anni, tag) e ListenBrainz (popolarità).
// (Last.fm dal 1/12/2026 richiede un abbonamento Pro per le chiavi: non lo usiamo più.)
//
//   node scripts/catalog/import.mjs --stage discover     # cerca album per ogni tag della tassonomia
//   node scripts/catalog/import.mjs --stage seed        # aggiunge gli album PIÙ ASCOLTATI (classifica ListenBrainz)
//   node scripts/catalog/import.mjs --stage enrich       # anno/ID/tag degli album che ne sono privi (es. i tuoi)
//   node scripts/catalog/import.mjs --stage popularity   # ascoltatori da ListenBrainz (serve a ordinare)
//   node scripts/catalog/import.mjs --stage remap        # tag grezzi -> tag curati -> punteggi mood
//   node scripts/catalog/import.mjs --stage prune        # tiene i N più ascoltati (mai quelli in una libreria)
//   node scripts/catalog/import.mjs --stage all          # discover + seed + enrich + popularity + remap
//
// Opzioni: --pages 8 (pagine da 100 risultati per ogni tag) · --max 60000 (tetto candidati)
//          --artists 1000 (per seed: quanti artisti top) · --top-albums 1000 (per seed: classifica generale)
//          --keep 20000 (per prune) · --budget-min 320 (si ferma da solo; rilanciandolo riprende)
//
// Variabili d'ambiente (in GitHub: Secrets del repository):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CONTACT_EMAIL
// Solo per i test:  MB_BASE, LB_BASE, REST_PREFIX, FAST=1

import { TAGS } from "../taxonomy/taxonomy.mjs";
import { normalize } from "../../src/lib/normalize.js";

const env = process.env;
const need = (k) => { if (!env[k]) { console.error(`Manca la variabile ${k}`); process.exit(2); } return env[k]; };
const arg = (name, def) => { const i = process.argv.indexOf("--" + name); return i > -1 ? process.argv[i + 1] : def; };

const STAGE = arg("stage", "all");
const PAGES = Number(arg("pages", 8));
const MAX_CANDIDATES = Number(arg("max", 60000));
const KEEP = Number(arg("keep", 20000));
const ARTISTS = Number(arg("artists", 1000));
const TOP_ALBUMS = Number(arg("top-albums", 1000));
const BUDGET_MS = Number(arg("budget-min", 320)) * 60_000;
const STARTED = Date.now();
const timeLeft = () => BUDGET_MS - (Date.now() - STARTED);

const SB = need("SUPABASE_URL").replace(/\/$/, "") + (env.REST_PREFIX ?? "/rest/v1");
const KEY = need("SUPABASE_SERVICE_ROLE_KEY");
const MB = env.MB_BASE || "https://musicbrainz.org/ws/2";
const LB = env.LB_BASE || "https://api.listenbrainz.org";
const UA = `FuoriTraccia/1.0 ( ${need("CONTACT_EMAIL")} )`;

// Titolo "da mostrare" senza suffissi tipo "(Deluxe Edition)" o "[2011 Remaster]".
// La chiave di confronto (normalize) li ignora comunque: questo serve solo all'aspetto.
const EDITION_SUFFIX = /\s*[\(\[][^)\]]*\b(remaster(?:ed)?|deluxe|edition|anniversary|expanded|bonus|reissue|mono|stereo|explicit)\b[^)\]]*[\)\]]\s*$/i;
const cleanTitle = (t) => {
  let c = t;
  for (let i = 0; i < 3; i++) { const n = c.replace(EDITION_SUFFIX, "").trim(); if (n === c) break; c = n; }
  return c || t;
};
const SKIP_ARTISTS = new Set(["various artists", "various", "va", "soundtrack"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, env.FAST ? 1 : ms));
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// --- HTTP con ritmo e nuovi tentativi ------------------------------------
const lastCall = {};
async function paced(kind, gapMs) {
  const wait = (lastCall[kind] || 0) + gapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall[kind] = Date.now();
}
async function http(kind, url, gapMs, { method = "GET", body } = {}) {
  // MusicBrainz limita per indirizzo IP e i server di GitHub ne condividono molti: più pazienza.
  const maxAttempts = kind === "mb" ? 8 : 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await paced(kind, gapMs);
    try {
      const res = await fetch(url, {
        method,
        headers: { "User-Agent": UA, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 429 || res.status === 503 || res.status >= 500) {
        const retry = Math.max(Number(res.headers.get("retry-after")) || 0, kind === "mb" ? attempt * 2 : attempt * 5);
        console.warn(`  ${kind}: HTTP ${res.status}, riprovo tra ${retry}s (tentativo ${attempt}/${maxAttempts})`);
        await sleep(retry * 1000);
        continue;
      }
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    } catch (err) {
      console.warn(`  ${kind}: ${err.message}, riprovo (${attempt}/${maxAttempts})`);
      await sleep(attempt * 3000);
    }
  }
  return { status: 0, data: null };
}
const mb = (path, params) => http("mb", `${MB}/${path}?${new URLSearchParams({ ...params, fmt: "json" })}`, 1500);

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

// --- Lettura dei dati MusicBrainz ----------------------------------------
const artistOf = (g) =>
  (g["artist-credit"] || []).map((c) => (c.name || c.artist?.name || "") + (c.joinphrase || "")).join("").trim();

// Tag + generi di un release group -> Map(nome -> voti). `null` = il risultato non contiene tag (campo assente).
function tagsOf(g) {
  if (!Array.isArray(g.tags) && !Array.isArray(g.genres)) return null;
  const m = new Map();
  for (const t of [...(g.tags || []), ...(g.genres || [])]) {
    const name = String(t.name || "").toLowerCase().trim();
    if (!name || name.length > 60) continue;
    m.set(name, Math.max(m.get(name) || 0, Number(t.count) || 0));
  }
  return m;
}
const yearOf = (g) => {
  const y = parseInt(String(g["first-release-date"] || "").slice(0, 4), 10);
  return y >= 1860 && y <= 2100 ? y : null;
};
const rawTagRows = (albumId, tags) =>
  [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)
    .map(([raw_tag, count]) => ({ album_id: albumId, raw_tag, count, source: "musicbrainz" }));

async function saveRawTags(rows) {
  for (const part of chunk(rows, 1000)) {
    must(await sb("/album_raw_tags?on_conflict=album_id,raw_tag", {
      method: "POST", body: part, prefer: "resolution=merge-duplicates,return=minimal",
    }), "salvataggio tag");
  }
}

// Upsert di album con ripiego se un ID MusicBrainz è già di un altro album (vincolo unico).
async function upsertAlbums(rows) {
  if (!rows.length) return [];
  const r = await sb("/albums?on_conflict=artist_norm,title_norm&select=id,artist_norm,title_norm", {
    method: "POST", body: rows, prefer: "resolution=merge-duplicates,return=representation",
  });
  if (r.ok) return r.data;
  if (r.status === 409 || (r.data && r.data.code === "23505")) {
    if (rows.length === 1) {
      if (!("mb_release_group_id" in rows[0])) throw new Error(`conflitto su un album senza ID: ${JSON.stringify(rows[0])}`);
      const { mb_release_group_id, ...rest } = rows[0]; // lo teniamo senza ID MusicBrainz
      return upsertAlbums([rest]);
    }
    const half = rows.length >> 1;
    return [...(await upsertAlbums(rows.slice(0, half))), ...(await upsertAlbums(rows.slice(half)))];
  }
  throw new Error(`inserimento album: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
}

// Salva righe-album (con eventuali tag e popolarità) senza sovrascrivere dati esistenti con dei vuoti.
async function saveRows(rows) {
  if (!rows.length) return { withTags: 0 };
  // Lo stesso album può arrivare con due ID MusicBrainz (originale e ristampa, stesso titolo):
  // il database non accetta due righe uguali nella stessa operazione. Ne tengo una sola
  // (la più ascoltata) e la completo con i dati dell'altra.
  const byKey = new Map();
  for (const row of rows) {
    const k = row.artist_norm + "|" + row.title_norm;
    const cur = byKey.get(k);
    if (!cur) { byKey.set(k, row); continue; }
    const better = (row.listeners ?? -1) > (cur.listeners ?? -1) ? row : cur;
    const other = better === row ? cur : row;
    better.year ??= other.year; better.tags ??= other.tags; better.listeners ??= other.listeners;
    byKey.set(k, better);
  }
  rows = [...byKey.values()];
  const usedMb = new Set();
  for (const row of rows) { // lo stesso ID in due album dello stesso blocco violerebbe il vincolo unico
    if (row.mb && usedMb.has(row.mb)) row.mb = null; else if (row.mb) usedMb.add(row.mb);
  }
  const now = new Date().toISOString();
  const groups = new Map();
  for (const row of rows) {
    const k = `${row.year ? "y" : "n"}${row.mb ? "m" : "n"}${row.listeners != null ? "l" : "n"}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  let withTags = 0;
  for (const grp of groups.values()) {
    const payload = grp.map((r) => ({
      title: r.title, artist: r.artist, title_norm: r.title_norm, artist_norm: r.artist_norm, mb_checked_at: now,
      ...(r.year ? { year: r.year } : {}), ...(r.mb ? { mb_release_group_id: r.mb } : {}),
      ...(r.listeners != null ? { listeners: r.listeners } : {}),
    }));
    const saved = await upsertAlbums(payload);
    const idByKey = new Map(saved.map((a) => [a.artist_norm + "|" + a.title_norm, a.id]));
    const tagRows = [], fetchedIds = [];
    for (const r of grp) {
      const id = idByKey.get(r.artist_norm + "|" + r.title_norm);
      if (!id || !r.tags) continue;
      tagRows.push(...rawTagRows(id, r.tags));
      fetchedIds.push(id);
    }
    await saveRawTags(tagRows);
    for (const ids of chunk(fetchedIds, 100)) {
      must(await sb(`/albums?id=in.(${ids.join(",")})`, { method: "PATCH", body: { tags_fetched_at: now }, prefer: "return=minimal" }), "aggiornamento album");
    }
    withTags += fetchedIds.length;
  }
  return { withTags };
}

// --- Fase 1: scoperta ------------------------------------------------------
const SECONDARY_EXCLUDED = ["live", "compilation", "soundtrack", "remix", "dj-mix", "mixtape/street", "demo", "spokenword", "interview", "audiobook"];
async function discover() {
  console.log(`\n== DISCOVER · MusicBrainz, fino a ${PAGES} pagine da 100 per tag, tetto ${MAX_CANDIDATES} candidati ==`);
  const names = [...new Set(TAGS.flatMap((t) => [t.slug, t.slug.replace(/-/g, " ")]))];
  const exclude = SECONDARY_EXCLUDED.map((s) => `NOT secondarytype:"${s}"`).join(" AND ");
  const seen = new Map();
  let pending = [];
  let flushed = 0, withTags = 0, tagsKnown = null;
  const skipped = [];

  async function flush() {
    const r = await saveRows(pending);
    withTags += r.withTags;
    flushed += pending.length;
    pending = [];
  }

  outer: for (const [i, name] of names.entries()) {
    for (let page = 0; page < PAGES; page++) {
      if (timeLeft() < 90_000) { console.log("Tempo a disposizione finito: mi fermo."); break outer; }
      const query = `tag:"${name}" AND primarytype:album AND ${exclude}`;
      const r = await mb("release-group", { query, limit: 100, offset: page * 100 });
      if (r.status !== 200) {
        console.warn(`  MusicBrainz ha risposto ${r.status} per "${name}": ${JSON.stringify(r.data).slice(0, 200)}`);
        skipped.push(name);
        break;
      }
      const list = r.data?.["release-groups"];
      if (!Array.isArray(list) || !list.length) break;
      if (tagsKnown === null) {
        tagsKnown = list.some((g) => Array.isArray(g.tags) || Array.isArray(g.genres));
        console.log(`  controllo: i risultati di ricerca ${tagsKnown ? "CONTENGONO" : "NON contengono"} i tag${tagsKnown ? "" : " (li scarico poi in 'enrich')"}`);
      }
      for (const g of list) {
        const title = cleanTitle(String(g.title || "").trim());
        const artist = artistOf(g);
        const tn = normalize(title), an = normalize(artist);
        if (!tn || !an || title.length > 200 || artist.length > 200 || SKIP_ARTISTS.has(an)) continue;
        const key = an + "|" + tn;
        if (seen.has(key)) continue;
        const row = { title, artist, title_norm: tn, artist_norm: an, year: yearOf(g), mb: g.id || null, tags: tagsOf(g) };
        seen.set(key, row);
        pending.push(row);
      }
      if (pending.length >= 300) await flush();
      if (seen.size >= MAX_CANDIDATES || list.length < 100) break;
    }
    if ((i + 1) % 20 === 0) console.log(`  ${i + 1}/${names.length} tag · ${seen.size} album distinti trovati`);
    if (seen.size >= MAX_CANDIDATES) { console.log("Tetto raggiunto."); break; }
  }
  await flush();
  console.log(`Discover finito: ${seen.size} album distinti (${withTags} con tag già scaricati).`);
  if (skipped.length) console.warn(`ATTENZIONE: ${skipped.length} tag saltati per errori di MusicBrainz (${skipped.slice(0, 8).join(", ")}${skipped.length > 8 ? "…" : ""}). Rilancia 'discover': i già presenti non si duplicano.`);
}


// --- Fase 1b: gli album più ascoltati (ListenBrainz) -------------------------
const lbGet = (path, params = {}) => http("lb", `${LB}${path}${Object.keys(params).length ? "?" + new URLSearchParams(params) : ""}`, 700);
async function seed() {
  console.log(`\n== SEED · album più ascoltati su ListenBrainz (classifica generale + primi ${ARTISTS} artisti) ==`);
  const cands = new Map(); // ID MusicBrainz -> riga
  const add = (mbid, title, artist, date, listeners) => {
    title = cleanTitle(String(title || "").trim()); artist = String(artist || "").trim();
    const tn = normalize(title), an = normalize(artist);
    if (!mbid || !tn || !an || title.length > 200 || artist.length > 200 || SKIP_ARTISTS.has(an)) return;
    const y = parseInt(String(date || "").slice(0, 4), 10);
    if (cands.has(mbid)) { // già visto (es. nella classifica generale): completo i dati mancanti
      const c = cands.get(mbid);
      if (c.listeners == null && listeners != null) c.listeners = listeners;
      if (!c.year && y >= 1860 && y <= 2100) c.year = y;
      return;
    }
    cands.set(mbid, { title, artist, title_norm: tn, artist_norm: an, mb: mbid, year: y >= 1860 && y <= 2100 ? y : null, listeners: listeners ?? null, tags: null });
  };

  // 1. classifica generale degli album
  for (const range of ["all_time", "year"]) {
    for (let off = 0; off < TOP_ALBUMS; off += 100) {
      const r = await lbGet("/1/stats/sitewide/release-groups", { range, count: 100, offset: off });
      const list = r.data?.payload?.release_groups;
      if (r.status !== 200 || !Array.isArray(list) || !list.length) {
        if (off === 0) console.warn(`  classifica ${range}: risposta ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
        break;
      }
      for (const x of list) add(x.release_group_mbid, x.release_group_name, x.artist_name, null, null);
    }
    console.log(`  dopo la classifica "${range}": ${cands.size} album`);
  }

  // 2. i primi artisti e i loro album più ascoltati
  const artists = [];
  for (let off = 0; off < ARTISTS; off += 100) {
    const r = await lbGet("/1/stats/sitewide/artists", { range: "all_time", count: 100, offset: off });
    const list = r.data?.payload?.artists;
    if (r.status !== 200 || !Array.isArray(list) || !list.length) {
      if (off === 0) console.warn(`  classifica artisti: risposta ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
      break;
    }
    artists.push(...list.filter((a) => a.artist_mbid));
  }
  console.log(`  ${artists.length} artisti con ID; cerco i loro album più ascoltati…`);
  let n = 0, shapeWarned = false;
  for (const a of artists.slice(0, ARTISTS)) {
    if (timeLeft() < 90_000) { console.log("Tempo a disposizione finito: mi fermo."); break; }
    const r = await lbGet(`/1/popularity/top-release-groups-for-artist/${a.artist_mbid}`);
    if (r.status !== 200 || !Array.isArray(r.data)) continue;
    let taken = 0;
    for (const x of r.data) {
      const type = x.release_group?.type;
      if (type && type !== "Album") continue;
      add(x.release_group_mbid, x.release_group?.name, x.artist?.name || a.artist_name, x.release_group?.date, x.total_user_count);
      if (++taken >= 10) break;
    }
    if (!taken && !shapeWarned && r.data.length) { shapeWarned = true; console.warn("  attenzione: nessun album riconosciuto nella risposta di ListenBrainz (formato inatteso?)"); }
    if (++n % 100 === 0) console.log(`  ${n}/${artists.length} artisti · ${cands.size} album candidati`);
  }

  // 3. salvataggio
  const rows = [...cands.values()];
  let saved = 0;
  for (const part of chunk(rows, 300)) { await saveRows(part); saved += part.length; }
  console.log(`Seed finito: ${saved} album salvati o aggiornati.`);
}

// --- Fase 2: completa anno / ID / tag degli album che ne sono privi ----------
const lucene = (s) => String(s).replace(/(["\\])/g, "\\$1");
async function enrich() {
  console.log("\n== ENRICH · anno, ID e tag degli album rimasti senza (1 richiesta/secondo) ==");
  let done = 0, found = 0;
  // A. Album con ID MusicBrainz ma senza tag: UNA ricerca ogni 25 (molto più veloce).
  while (timeLeft() > 30_000) {
    const rows = must(await sb("/albums?tags_fetched_at=is.null&mb_release_group_id=not.is.null&select=id,mb_release_group_id&limit=25"), "coda enrich veloce");
    if (!rows.length) break;
    const q = rows.map((r) => `rgid:${r.mb_release_group_id}`).join(" OR ");
    const res = await mb("release-group", { query: q, limit: 100 });
    if (res.status === 0) break; // rete: riprovo alla prossima corsa
    const byId = new Map((res.data?.["release-groups"] || []).map((g) => [g.id, g]));
    for (const r of rows) {
      const g = byId.get(r.mb_release_group_id);
      const tags = g ? (tagsOf(g) ?? new Map()) : new Map();
      if (tags.size) await saveRawTags(rawTagRows(r.id, tags));
      const y = g ? yearOf(g) : null;
      must(await sb(`/albums?id=eq.${r.id}`, {
        method: "PATCH", prefer: "return=minimal",
        body: { tags_fetched_at: new Date().toISOString(), mb_checked_at: new Date().toISOString(), ...(y ? { year: y } : {}) },
      }), "aggiornamento album");
      done++; if (g) found++;
    }
    if (done % 500 < 25) console.log(`  ${done} completati a blocchi, ${found} trovati`);
  }

  // B. Album senza ID: una ricerca per album, poi (se mancano i tag) una richiesta di dettaglio.
  while (timeLeft() > 30_000) {
    const rows = must(await sb("/albums?tags_fetched_at=is.null&select=id,title,artist,title_norm,mb_release_group_id&order=listeners.desc.nullslast,created_at.asc&limit=25"), "coda enrich");
    if (!rows.length) { console.log("Nessun album da completare."); break; }
    for (const al of rows) {
      if (timeLeft() < 30_000) break;
      let mbid = al.mb_release_group_id, year = null, tags = null;

      if (!mbid) {
        const q = `releasegroup:"${lucene(cleanTitle(al.title))}" AND artist:"${lucene(al.artist)}"`;
        const s = await mb("release-group", { query: q, limit: 5 });
        if (s.status === 0) continue; // rete: riprovo alla prossima corsa
        const hit = (s.data?.["release-groups"] || []).find((g) => Number(g.score) >= 90 && normalize(g.title) === al.title_norm);
        if (hit) { mbid = hit.id; year = yearOf(hit); tags = tagsOf(hit); }
      }
      if (mbid && tags === null) {
        const l = await mb(`release-group/${mbid}`, { inc: "tags+genres" });
        if (l.status === 0) continue;
        if (l.status === 200) { tags = tagsOf(l.data) ?? new Map(); year = year ?? yearOf(l.data); }
        else tags = new Map(); // 404 ecc.: niente da scaricare
      }
      if (!mbid) tags = new Map();
      if (tags.size) await saveRawTags(rawTagRows(al.id, tags));

      const patch = { tags_fetched_at: new Date().toISOString(), mb_checked_at: new Date().toISOString(), ...(year ? { year } : {}) };
      let res = await sb(`/albums?id=eq.${al.id}`, { method: "PATCH", body: { ...patch, ...(mbid && !al.mb_release_group_id ? { mb_release_group_id: mbid } : {}) }, prefer: "return=minimal" });
      if (!res.ok && res.status === 409) res = await sb(`/albums?id=eq.${al.id}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      must(res, "aggiornamento album");
      done++; if (mbid) found++;
      if (done % 100 === 0) console.log(`  ${done} completati, ${found} con corrispondenza`);
    }
  }
  console.log(`Enrich finito: ${done} completati, ${found} con corrispondenza.`);
}

// --- Fase 3: popolarità da ListenBrainz -------------------------------------
async function popularity() {
  console.log("\n== POPULARITY · ascoltatori da ListenBrainz ==");
  let done = 0, withListens = 0;
  while (timeLeft() > 30_000) {
    const rows = must(await sb("/albums?mb_release_group_id=not.is.null&listeners=is.null&select=mb_release_group_id&limit=50"), "coda popolarità");
    if (!rows.length) { console.log("Nessun album senza popolarità."); break; }
    const ids = rows.map((r) => r.mb_release_group_id);
    const r = await http("lb", `${LB}/1/popularity/release-group`, 600, { method: "POST", body: { release_group_mbids: ids } });
    if (r.status === 0) { console.warn("  ListenBrainz non risponde: mi fermo (rilancia più tardi)."); break; }
    if (r.status !== 200 || !Array.isArray(r.data)) {
      console.warn(`  ListenBrainz ha risposto ${r.status}: ${JSON.stringify(r.data).slice(0, 200)} — mi fermo.`);
      break;
    }
    const byId = new Map(r.data.map((x) => [x.release_group_mbid, Number(x.total_user_count) || 0]));
    const out = ids.map((id) => ({ mbid: id, l: byId.get(id) ?? 0 })); // chi manca = 0, così esce dalla coda
    must(await sb("/rpc/set_album_listeners", { method: "POST", body: { p_rows: out } }), "salvataggio popolarità");
    done += ids.length; withListens += out.filter((o) => o.l > 0).length;
    if (done % 1000 < 50) console.log(`  ${done} album elaborati (${withListens} con ascolti)`);
  }
  console.log(`Popularity finito: ${done} album elaborati, ${withListens} con almeno un ascoltatore.`);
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

// --- Potatura (a parte, perché cancella) -----------------------------------
async function prune() {
  console.log(`\n== PRUNE · tengo i ${KEEP} album più ascoltati (mai quelli nelle librerie degli utenti) ==`);
  const n = must(await sb("/rpc/prune_catalog", { method: "POST", body: { p_keep: KEEP } }), "potatura");
  console.log(`  ${n} album tolti dal catalogo`);
  must(await sb("/rpc/refresh_album_mood_scores", { method: "POST", body: {} }), "aggiornamento punteggi");
  const s = await sb("/catalog_stats?select=*");
  if (s.ok) console.log("  stato catalogo:", JSON.stringify(s.data[0]));
}

const stages = { discover, seed, enrich, popularity, remap, prune };
const run = STAGE === "all" ? ["discover", "seed", "enrich", "popularity", "remap"] : [STAGE];
for (const s of run) {
  if (!stages[s]) { console.error(`Fase sconosciuta: ${s}`); process.exit(2); }
  await stages[s]();
}
if (["discover", "seed", "enrich", "popularity"].includes(STAGE)) console.log("\nSuggerimento: finite le fasi, lancia anche 'remap' per aggiornare i punteggi mood.");
