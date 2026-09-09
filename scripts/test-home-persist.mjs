// Test della persistenza della Home fra un cambio pagina e l'altro.
//
//   node scripts/test-home-persist.mjs
//
// Copre le due cause per cui la Home ripartiva da zero tornandoci:
//   1. `AlbumCover` rifaceva il fetch della copertina a ogni mount
//      → si prova il modulo REALE `src/lib/coverCache.js`
//   2. `pickFeatured` non è idempotente e restituiva album diversi a ogni
//      chiamata → si prova con la funzione REALE `src/data/featured.js`
//
// `transition:persist` non c'entra e non avrebbe aiutato: conserva un nodo solo
// se esiste in ENTRAMBE le pagine dello swap, e HomeApp esiste solo su `/`.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let pass = 0;
let fail = 0;
function check(nome, cond, extra = "") {
  if (cond) {
    pass++;
    console.log(`  OK   ${nome}`);
  } else {
    fail++;
    console.log(`  FAIL ${nome}${extra ? "  — " + extra : ""}`);
  }
}

// --- sessionStorage finto, prima di importare qualunque cosa -------------
const store = new Map();
globalThis.window = {
  sessionStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  },
};

console.log("\n--- persistenza della Home ---\n");

// ====================================================================== 1
// Cache delle copertine — modulo reale
{
  const { readCover, writeCover, coverKey } = await import(
    new URL("../src/lib/coverCache.js", import.meta.url).href
  );

  check(
    "copertina mai cercata: `undefined` (≠ cercata e assente)",
    readCover("Radiohead", "OK Computer") === undefined
  );

  writeCover("Radiohead", "OK Computer", "https://esempio/ok.jpg");
  const hit = readCover("Radiohead", "OK Computer");
  check("dopo la scrittura: si rilegge l'url", hit && hit.url === "https://esempio/ok.jpg");

  // il "non esiste" DEVE essere memorizzato, altrimenti ogni ritorno in Home
  // riprova le copertine che già sappiamo mancanti
  writeCover("Artista Ignoto", "Disco Inesistente", null);
  const miss = readCover("Artista Ignoto", "Disco Inesistente");
  check("un 'non esiste' resta memorizzato come tale", miss !== undefined && miss.url === null);

  check(
    "la chiave ignora maiuscole e spazi ai bordi",
    coverKey("  RADIOHEAD ", "Ok Computer") === coverKey("radiohead", "  ok computer")
  );

  // sopravvivenza a un reload vero: nuova mappa in memoria, stesso storage
  const before = store.size;
  check("la voce è finita anche in sessionStorage", before > 0);
}

// ====================================================================== 2
// Stabilità della riga "Consigli per <momento>" — funzione reale
{
  // src/data usa import senza estensione (li risolve Vite, non Node): copia
  // temporanea con le estensioni aggiunte.
  const tmp = path.join(ROOT, "node_modules", ".ft-home-test");
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, "src/data"))) {
    if (!f.endsWith(".js")) continue;
    const src = fs
      .readFileSync(path.join(ROOT, "src/data", f), "utf8")
      .replace(/(from\s+")(\.\/[A-Za-z0-9_-]+)(")/g, "$1$2.js$3");
    fs.writeFileSync(path.join(tmp, f), src);
  }
  const { getContext, pickFeatured } = await import(
    new URL(`file:///${path.join(tmp, "featured.js").replace(/\\/g, "/")}`).href
  );

  const ctx = getContext();
  const titoli = (a) => a.map((x) => x.title).join("|");

  // SENZA cache: è il difetto di partenza. Se un giorno pickFeatured diventa
  // idempotente questo fallisce, ed è giusto saperlo.
  const senza = [1, 2, 3].map(() => titoli(pickFeatured(ctx, 12, 7, null)));
  check(
    "senza cache la riga cambia a ogni chiamata (il difetto di partenza)",
    new Set(senza).size > 1,
    "le tre chiamate hanno dato lo stesso risultato"
  );

  // CON la cache per chiave, come fa ora HomeApp
  let cache = { chiave: null, albums: [] };
  const conCache = () => {
    const chiave = `2026-09-10|${ctx.slot}|`;
    if (cache.chiave !== chiave) cache = { chiave, albums: pickFeatured(ctx, 12, 7, null) };
    return titoli(cache.albums);
  };
  const con = [1, 2, 3].map(conCache);
  check("con la cache per contesto la riga resta identica", new Set(con).size === 1);

  fs.rmSync(tmp, { recursive: true, force: true });
}

// ====================================================================== 3
// Le due correzioni sono davvero nel codice, non solo qui nel test
{
  const home = fs.readFileSync(path.join(ROOT, "src/components/islands/HomeApp.jsx"), "utf8");
  check("HomeApp congela liveNow per contesto", /liveNowCache/.test(home));
  check("HomeApp salta lo stagger dopo la prima visita", /staggerGiaVisto/.test(home));
  check("HomeApp emette ft:home-ready", /ft:home-ready/.test(home));

  const cover = fs.readFileSync(path.join(ROOT, "src/components/islands/AlbumCover.jsx"), "utf8");
  check("AlbumCover legge la cache prima di chiamare la rete", /readCover/.test(cover));
  check("AlbumCover scrive in cache anche gli esiti negativi", /writeCover\(artist, title, found\)/.test(cover));
  check("AlbumCover segnala quando una copertina si assesta", /ft:cover-settled/.test(cover));
}

console.log(`\n${pass} verifiche superate, ${fail} fallite.`);
process.exit(fail ? 1 : 0);
