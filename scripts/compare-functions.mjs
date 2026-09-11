// Test di parità Netlify ↔ Vercel.
//
// Invoca in-process l'handler Netlify (netlify/functions/*.js, CommonJS) e il
// gemello Vercel (api/*.js, ESM) con la STESSA richiesta, poi confronta
// statusCode, header e corpo della risposta.
//
//   node scripts/compare-functions.mjs            tutti i casi
//   node scripts/compare-functions.mjs --offline  solo i casi senza rete
//   node scripts/compare-functions.mjs cover      solo gli endpoint che matchano
//
// Le variabili d'ambiente vengono lette da .env (nessuna dipendenza aggiunta).
//
// Due casi live sono confrontati per FORMA e non alla lettera:
//  - gemini: il modello può variare la risposta anche a temperature 0;
//  - album-lookup: idem, passa dal modello prima di Discogs.
// Per questi si confrontano status, header, chiavi e tipi. Tutto il resto è
// confronto esatto.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// --- .env -> process.env ------------------------------------------------
function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();

// --- caricamento degli handler -----------------------------------------
// netlify/functions/*.js è CommonJS dentro un package "type": "module": Node lo
// parserebbe come ESM e fallirebbe su `exports.handler`. Si copia in un .cjs
// dentro node_modules/ (già gitignorato, e la risoluzione dei pacchetti resta
// quella del progetto) e lo si carica con require.
const SHIM_DIR = path.join(ROOT, "node_modules", ".ft-parity");

function loadNetlifyHandler(name) {
  fs.mkdirSync(SHIM_DIR, { recursive: true });
  const dest = path.join(SHIM_DIR, `${name}.cjs`);
  fs.writeFileSync(dest, fs.readFileSync(path.join(ROOT, "netlify", "functions", `${name}.js`)));
  const require = createRequire(path.join(SHIM_DIR, "loader.cjs"));
  delete require.cache[dest];
  return require(dest).handler;
}

async function loadVercelHandler(name) {
  const url = new URL(`../api/${name}.js`, import.meta.url);
  const mod = await import(`${url.href}?t=${Date.now()}`);
  return mod.default;
}

// --- adattatori: una richiesta astratta -> le due firme -----------------
function toNetlifyEvent(reqSpec) {
  return {
    httpMethod: reqSpec.method,
    body: reqSpec.body === undefined ? null : JSON.stringify(reqSpec.body),
    queryStringParameters: reqSpec.query || null,
    headers: { "content-type": "application/json" },
  };
}

function toVercelReq(reqSpec) {
  return {
    method: reqSpec.method,
    // Vercel pre-parsa il JSON: si passa l'oggetto, come in produzione.
    body: reqSpec.body === undefined ? undefined : reqSpec.body,
    query: reqSpec.query || {},
    headers: { "content-type": "application/json" },
  };
}

function mockRes() {
  const headers = {};
  const state = { statusCode: 200, body: "" };
  const res = {
    setHeader(k, v) {
      headers[k] = v;
      return res;
    },
    status(c) {
      state.statusCode = c;
      return res;
    },
    send(b) {
      state.body = b === undefined || b === null ? "" : String(b);
      return res;
    },
    json(o) {
      headers["Content-Type"] = "application/json";
      state.body = JSON.stringify(o);
      return res;
    },
    end(b) {
      return res.send(b);
    },
    _result() {
      return { statusCode: state.statusCode, headers, body: state.body };
    },
  };
  return res;
}

// --- normalizzazione per il confronto ----------------------------------
function lowerKeys(h) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) out[String(k).toLowerCase()] = String(v);
  return out;
}

function parseBody(body) {
  if (!body) return body === "" ? "" : body;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

// Forma di un valore: chiavi e tipi, senza i contenuti generati dal modello.
function shape(v) {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : [];
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = shape(v[k]);
    return out;
  }
  return typeof v;
}

function diff(a, b) {
  const A = JSON.stringify(a, null, 2);
  const B = JSON.stringify(b, null, 2);
  return A === B ? null : { netlify: A, vercel: B };
}

// --- casi di prova ------------------------------------------------------
const CASES = [
  // --- cover -----------------------------------------------------------
  { fn: "cover", name: "OPTIONS (preflight CORS)", offline: true, req: { method: "OPTIONS" } },
  { fn: "cover", name: "POST -> 405", offline: true, req: { method: "POST", body: {} } },
  { fn: "cover", name: "GET senza parametri -> 400", offline: true, req: { method: "GET", query: {} } },
  { fn: "cover", name: "GET title mancante -> 400", offline: true, req: { method: "GET", query: { artist: "Radiohead" } } },
  {
    fn: "cover",
    name: "GET parametri che si normalizzano a vuoto -> 200 null",
    offline: true,
    req: { method: "GET", query: { artist: "(((", title: "[[[" } },
  },
  {
    fn: "cover",
    name: "GET live: Radiohead / OK Computer (iTunes)",
    // cache Supabase disattivata: altrimenti la seconda chiamata risponderebbe
    // dalla cache scritta dalla prima e i due esiti non sarebbero confrontabili.
    envOff: ["SUPABASE_SERVICE_ROLE_KEY"],
    req: { method: "GET", query: { artist: "Radiohead", title: "OK Computer" } },
  },
  {
    fn: "cover",
    name: "GET live: album inesistente -> null",
    envOff: ["SUPABASE_SERVICE_ROLE_KEY"],
    req: { method: "GET", query: { artist: "Qwertyuiop Zxcvbnm", title: "Asdfghjkl Poiuytrewq" } },
  },
  {
    fn: "cover",
    name: "GET live: senza LASTFM_API_KEY la fonte si spegne, le altre no",
    // Non c'e' un caso live "che trova solo Last.fm": MusicBrainz risponde 503
    // a caso e ritenta, quindi lo stesso album puo' uscire da fonti diverse
    // nelle due invocazioni e il confronto diventerebbe ballerino. Qui si
    // verifica il ramo deterministico: chiave assente -> fonte muta, e le due
    // copie devono comportarsi identicamente.
    envOff: ["SUPABASE_SERVICE_ROLE_KEY", "LASTFM_API_KEY"],
    req: { method: "GET", query: { artist: "Qwertyuiop Zxcvbnm", title: "Asdfghjkl Poiuytrewq" } },
  },

  // --- weather ---------------------------------------------------------
  { fn: "weather", name: "OPTIONS (preflight CORS)", offline: true, req: { method: "OPTIONS" } },
  { fn: "weather", name: "GET -> 405", offline: true, req: { method: "GET" } },
  { fn: "weather", name: "POST coordinate non valide -> 400", offline: true, req: { method: "POST", body: { lat: 999, lon: 0 } } },
  { fn: "weather", name: "POST senza coordinate -> 400", offline: true, req: { method: "POST", body: {} } },
  { fn: "weather", name: "POST live: Roma", req: { method: "POST", body: { lat: 41.9, lon: 12.5 } } },

  // --- discogs ---------------------------------------------------------
  { fn: "discogs", name: "OPTIONS (preflight CORS)", offline: true, req: { method: "OPTIONS" } },
  { fn: "discogs", name: "POST azione non valida -> 400", offline: true, req: { method: "POST", body: { action: "boh" } } },
  { fn: "discogs", name: "POST search query corta -> 400", offline: true, req: { method: "POST", body: { action: "search", q: "a" } } },
  { fn: "discogs", name: "POST release senza id -> 400", offline: true, req: { method: "POST", body: { action: "release" } } },
  {
    fn: "discogs",
    name: "POST token assente -> 500",
    offline: true,
    envOff: ["DISCOGS_TOKEN"],
    req: { method: "POST", body: { action: "search", q: "kind of blue" } },
  },
  { fn: "discogs", name: "POST live: master-search 'OK Computer'", req: { method: "POST", body: { action: "master-search", q: "OK Computer" } } },
  { fn: "discogs", name: "POST live: search 'Kind of Blue'", req: { method: "POST", body: { action: "search", q: "Kind of Blue" } } },

  // --- album-lookup ----------------------------------------------------
  { fn: "album-lookup", name: "OPTIONS (preflight CORS)", offline: true, req: { method: "OPTIONS" } },
  { fn: "album-lookup", name: "GET -> 405", offline: true, req: { method: "GET" } },
  { fn: "album-lookup", name: "POST query vuota -> 400", offline: true, req: { method: "POST", body: { query: "" } } },
  {
    fn: "album-lookup",
    name: "POST senza GEMINI_API_KEY -> degrada a mood",
    offline: true,
    envOff: ["GEMINI_API_KEY"],
    req: { method: "POST", body: { query: "OK Computer dei Radiohead" } },
  },
  {
    fn: "album-lookup",
    name: "POST live: 'OK Computer Radiohead' (forma)",
    compare: "shape",
    req: { method: "POST", body: { query: "OK Computer Radiohead" } },
  },
  {
    fn: "album-lookup",
    name: "POST live: 'qualcosa per un pomeriggio di pioggia' -> mood",
    req: { method: "POST", body: { query: "qualcosa per un pomeriggio di pioggia" } },
  },

  // --- gemini ----------------------------------------------------------
  { fn: "gemini", name: "OPTIONS (preflight CORS)", offline: true, req: { method: "OPTIONS" } },
  {
    fn: "gemini",
    name: "POST senza GEMINI_API_KEY -> 500",
    offline: true,
    envOff: ["GEMINI_API_KEY"],
    req: { method: "POST", body: { prompt: "ciao" } },
  },
  {
    fn: "gemini",
    name: "POST live: 3 album JSON verificati su Discogs (forma)",
    compare: "shape",
    req: {
      method: "POST",
      body: {
        payload: {
          contents: [
            {
              parts: [
                {
                  text: "Consiglia esattamente 3 album (mai singoli) per un pomeriggio di pioggia. Rispondi in JSON: {\"albums\":[{\"artist\":\"\",\"title\":\"\",\"year\":\"\",\"genre\":\"\",\"description\":\"\"}]}",
                },
              ],
            },
          ],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        },
      },
    },
  },
  {
    fn: "gemini",
    name: "POST live: chat testuale libera (forma)",
    compare: "shape",
    req: { method: "POST", body: { prompt: "In una frase: che disco è Kind of Blue?" } },
  },
];

// --- esecuzione ---------------------------------------------------------
const args = process.argv.slice(2);
const offlineOnly = args.includes("--offline");
const filters = args.filter((a) => !a.startsWith("--"));

async function runCase(c) {
  const saved = {};
  for (const k of c.envOff || []) {
    saved[k] = process.env[k];
    delete process.env[k];
  }

  try {
    // Gli handler vanno ricaricati a ogni caso: leggono process.env a livello
    // di modulo (es. MODEL_FALLBACK_CHAIN in gemini).
    const netlifyHandler = loadNetlifyHandler(c.fn);
    const vercelHandler = await loadVercelHandler(c.fn);

    const nRaw = await netlifyHandler(toNetlifyEvent(c.req), {});
    const res = mockRes();
    await vercelHandler(toVercelReq(c.req), res);
    const vRaw = res._result();

    const netlify = {
      statusCode: nRaw.statusCode,
      headers: lowerKeys(nRaw.headers),
      body: parseBody(nRaw.body),
    };
    const vercel = {
      statusCode: vRaw.statusCode,
      headers: lowerKeys(vRaw.headers),
      body: parseBody(vRaw.body),
    };

    if (c.compare === "shape") {
      netlify.body = shape(netlify.body);
      vercel.body = shape(vercel.body);
    }

    return { ok: !diff(netlify, vercel), d: diff(netlify, vercel) };
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const selected = CASES.filter(
  (c) => (!offlineOnly || c.offline) && (!filters.length || filters.some((f) => c.fn.includes(f)))
);

let pass = 0;
let fail = 0;

for (const c of selected) {
  const label = `${c.fn.padEnd(13)} ${c.name}`;
  let r;
  try {
    r = await runCase(c);
  } catch (e) {
    r = { ok: false, d: { netlify: `ECCEZIONE: ${e && e.stack}`, vercel: "" } };
  }
  if (r.ok) {
    pass++;
    console.log(`  OK   ${label}`);
  } else {
    fail++;
    console.log(`  DIFF ${label}`);
    console.log("       --- netlify ---");
    console.log(String(r.d.netlify).split("\n").map((l) => "       " + l).join("\n"));
    console.log("       --- vercel ----");
    console.log(String(r.d.vercel).split("\n").map((l) => "       " + l).join("\n"));
  }
}

console.log(`\n${pass} identiche, ${fail} divergenti, su ${selected.length} richieste.`);
process.exit(fail ? 1 : 0);
