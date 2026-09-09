// Test di regressione: chiudere l'overlay dettaglio NON deve provocare né un
// reload del browser né uno swap di documento del router di Astro.
//
//   node scripts/test-overlay-close.mjs
//   node scripts/test-overlay-close.mjs --before   (verifica che il bug fosse reale)
//
// Non è un mock del router: carica il VERO `astro/dist/transitions/router.js`
// (con `import.meta.env` risolto, unica modifica) sopra un ambiente minimo —
// history a stack reale, location, document, EventTarget come window. Anche lo
// script di shell è quello vero, estratto da src/layouts/BaseLayout.astro.
//
// Cosa NON copre: il rendering. Non prova che l'overlay sparisca a schermo,
// prova che nessuna delle due strade che ricaricano la pagina viene imboccata,
// e che l'ordine di registrazione dei listener è quello che serve.

import fs from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BEFORE = process.argv.includes("--before");

// ---------------------------------------------------------------- ambiente
const log = { hardNavigations: [], fetches: [], preparations: [] };

const win = new EventTarget();
globalThis.window = win;
globalThis.addEventListener = win.addEventListener.bind(win);
globalThis.removeEventListener = win.removeEventListener.bind(win);
globalThis.dispatchEvent = win.dispatchEvent.bind(win);

class PopStateEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.state = init.state ?? null;
  }
}
globalThis.PopStateEvent = PopStateEvent;

// --- location -----------------------------------------------------------
function makeLocation(href) {
  const u = new URL(href);
  return {
    get href() {
      return u.href;
    },
    set href(v) {
      // Il router ci arriva SOLO per arrendersi: è la navigazione piena del
      // browser, cioè il "reload" che stiamo cacciando.
      log.hardNavigations.push(String(v));
    },
    get origin() {
      return u.origin;
    },
    get pathname() {
      return u.pathname;
    },
    get search() {
      return u.search;
    },
    get hash() {
      return u.hash;
    },
    _set(next) {
      const n = new URL(next, u.href);
      u.href = n.href;
    },
  };
}
globalThis.location = makeLocation("https://x.test/");

// --- history: stack reale ----------------------------------------------
const stack = [{ state: null, url: "https://x.test/" }];
let idx = 0;
globalThis.history = {
  scrollRestoration: "auto",
  get state() {
    return stack[idx].state;
  },
  get length() {
    return stack.length;
  },
  pushState(state, _title, url) {
    stack.splice(idx + 1);
    const next = url == null ? stack[idx].url : new URL(url, stack[idx].url).href;
    stack.push({ state: structuredClone(state), url: next });
    idx = stack.length - 1;
    location._set(next);
  },
  replaceState(state, _title, url) {
    const next = url == null ? stack[idx].url : new URL(url, stack[idx].url).href;
    stack[idx] = { state: structuredClone(state), url: next };
    location._set(next);
  },
  go(delta) {
    const target = idx + delta;
    if (target < 0 || target >= stack.length) return;
    idx = target;
    location._set(stack[idx].url);
    // Il browser consegna lo stato della voce su cui si atterra.
    win.dispatchEvent(new PopStateEvent("popstate", { state: stack[idx].state }));
  },
  back() {
    this.go(-1);
  },
  forward() {
    this.go(1);
  },
};

// --- document (il minimo che il router tocca) ---------------------------
const docTarget = new EventTarget();
const el = (attrs = {}) => {
  const classi = new Set();
  return {
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute() {},
    removeAttribute() {},
    dataset: {},
    style: { setProperty() {}, removeProperty() {} },
    append() {},
    className: "",
    textContent: "",
    // Serve allo script della schermata di benvenuto, che vive nello stesso
    // BaseLayout: qui non è sotto test, deve solo non far esplodere niente.
    classList: {
      add: (...c) => c.forEach((x) => classi.add(x)),
      remove: (...c) => c.forEach((x) => classi.delete(x)),
      contains: (c) => classi.has(c),
    },
  };
};
globalThis.document = {
  addEventListener: docTarget.addEventListener.bind(docTarget),
  removeEventListener: docTarget.removeEventListener.bind(docTarget),
  dispatchEvent: docTarget.dispatchEvent.bind(docTarget),
  title: "FUORITRACCIA",
  documentElement: el(),
  body: el(),
  createElement: () => el(),
  getElementsByTagName: () => [],
  querySelectorAll: () => [],
  // La pagina HA le view transitions attive: è il presupposto del bug.
  querySelector: (sel) =>
    sel.includes("astro-view-transitions-enabled") ? el({ content: "" }) : null,
  // Presenza di startViewTransition => il router registra il suo popstate.
  startViewTransition: (cb) => {
    const done = Promise.resolve().then(cb);
    return {
      updateCallbackDone: done,
      ready: done,
      finished: done,
      skipTransition() {},
    };
  },
};
globalThis.scrollX = 0;
globalThis.scrollY = 0;
globalThis.scrollTo = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.DOMParser = class {
  parseFromString() {
    return { querySelector: () => null, querySelectorAll: () => [] };
  }
};
globalThis.fetch = async (href) => {
  log.fetches.push(String(href));
  return {
    headers: { get: () => "text/plain" }, // non-HTML => il router rinuncia
    text: async () => "",
    redirected: false,
    url: String(href),
  };
};

// -------------------------------------------- 1) script di shell (il vero)
// Nell'HTML reale è uno <script> classico inline in <body>: viene eseguito
// durante il parsing, quindi PRIMA dei module script differiti di <head>.
// Qui riproduciamo lo stesso ordine.
// In modalità --before si prende lo script di shell com'era prima della
// correzione, da git (HEAD), invece di rifabbricarlo: così il confronto è fra
// due versioni entrambe reali.
const layout = BEFORE
  ? execSync("git show HEAD:src/layouts/BaseLayout.astro", { cwd: ROOT }).toString("utf8")
  : fs.readFileSync(path.join(ROOT, "src/layouts/BaseLayout.astro"), "utf8");
// BaseLayout ha più di uno script inline (quello dello splash sta in <head>):
// serve QUELLO della shell, riconoscibile dalla guardia __ftShellInit.
const m = [...layout.matchAll(/<script is:inline>([\s\S]*?)<\/script>/g)]
  .map((x) => x)
  .find((x) => x[1].includes("__ftShellInit"));
if (!m) throw new Error("script di shell non trovato in BaseLayout.astro");
if (BEFORE && /ft:popstate/.test(m[1])) {
  throw new Error("HEAD contiene già la correzione: --before non proverebbe nulla");
}
new Function(m[1])();

// ------------------------------------------- 2) router di Astro (il vero)
// Unica modifica al sorgente: import.meta.env risolto (è sintassi Vite).
const SHIM = path.join(ROOT, "node_modules", ".ft-popstate-test");
fs.rmSync(SHIM, { recursive: true, force: true });
fs.mkdirSync(SHIM, { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, "node_modules/astro/dist/transitions"))) {
  if (!f.endsWith(".js")) continue;
  const src = fs
    .readFileSync(path.join(ROOT, "node_modules/astro/dist/transitions", f), "utf8")
    .replace(/import\.meta\.env\.SSR/g, "false")
    .replace(/import\.meta\.env\.DEV/g, "false");
  fs.writeFileSync(path.join(SHIM, f), src);
}
await import(new URL(`file:///${path.join(SHIM, "router.js").replace(/\\/g, "/")}`).href);

document.addEventListener("astro:before-preparation", (e) => {
  log.preparations.push(`${e.from?.pathname ?? "?"} -> ${e.to?.pathname ?? "?"}`);
});

// ------------------------------------------------------- 3) isole (React)
// Stessa logica dei due handler in AlbumDetailOverlay.jsx e ScopriApp.jsx.
const overlay = { open: false, teardowns: 0 };
const search = { applied: 0, cleared: 0 };

function overlayOnPop() {
  if (!overlay.open) return;
  overlay.open = false;
  overlay.teardowns++;
  setTimeout(() => {
    window.__ftAlbumOpen = false;
  }, 0);
}
function searchOnPop(e) {
  if (window.__ftAlbumOpen) return;
  const st = e.type === "ft:popstate" ? e.detail?.state : e.state;
  if (st?.ftSearch?.albums?.length) search.applied++;
  else if (!st?.ftOverlay) search.cleared++;
}
if (!BEFORE) {
  window.addEventListener("ft:popstate", overlayOnPop);
  window.addEventListener("ft:popstate", searchOnPop);
}
window.addEventListener("popstate", overlayOnPop);
window.addEventListener("popstate", searchOnPop);

// ------------------------------------------------------------------ utils
const tick = () => new Promise((r) => setTimeout(r, 0));

function openOverlay() {
  overlay.open = true;
  window.__ftAlbumOpen = true;
  history.pushState({ ftOverlay: true }, "");
}

function snapshot() {
  return {
    hard: log.hardNavigations.length,
    fetch: log.fetches.length,
    prep: log.preparations.length,
  };
}

let pass = 0;
let fail = 0;
function check(name, cond, extra = "") {
  if (cond) {
    pass++;
    console.log(`  OK   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${extra ? "  — " + extra : ""}`);
  }
}

// ------------------------------------------------------------------ prove
console.log(BEFORE ? "\n--- codice PRIMA della correzione ---\n" : "\n--- codice attuale ---\n");

// Il router deve aver registrato il suo listener DOPO il nostro: lo verifichiamo
// dal fatto che un popstate di pagina interna non lo raggiunge mai.
document.dispatchEvent(new Event("astro:page-load"));

// -- Scenario 1: apri e chiudi l'overlay 10 volte di fila (desktop, backdrop) --
{
  const before = snapshot();
  for (let i = 0; i < 10; i++) {
    openOverlay();
    history.back(); // = requestClose(): backdrop, tasto X ed Esc passano tutti di qui
    await tick();
  }
  const after = snapshot();
  check(
    "10 aperture/chiusure di fila: nessun reload del browser",
    after.hard === before.hard,
    `${after.hard - before.hard} navigazioni piene`
  );
  check(
    "10 aperture/chiusure di fila: nessuno swap di documento (nessun fetch)",
    after.fetch === before.fetch,
    `${after.fetch - before.fetch} fetch`
  );
  check(
    "10 aperture/chiusure di fila: il router non è mai stato coinvolto",
    after.prep === before.prep,
    `${after.prep - before.prep} transizioni avviate`
  );
  check("l'overlay si è chiuso tutte e 10 le volte", overlay.teardowns === 10, `${overlay.teardowns}/10`);
  // Dopo back() il browser tiene comunque la voce in avanti: length resta 2.
  // Quello che conta è che 10 cicli non lascino 10 voci sentinella.
  check(
    "le voci sentinella non si accumulano nella history",
    history.length === 2,
    `length=${history.length}`
  );
  check("ScopriApp non ha toccato i risultati", search.applied === 0 && search.cleared === 0);
}

// -- Scenario 2: overlay aperto sopra dei risultati di ricerca -------------
{
  history.pushState({ ftSearch: { albums: [{ t: 1 }] } }, "", "/?mood=pioggia");
  document.dispatchEvent(new Event("astro:page-load"));
  const before = snapshot();
  for (let i = 0; i < 5; i++) {
    openOverlay();
    history.back();
    await tick();
  }
  const after = snapshot();
  check("con risultati a schermo: nessun reload", after.hard === before.hard);
  check("con risultati a schermo: nessun refetch dei risultati", after.fetch === before.fetch);
  check(
    "con risultati a schermo: ScopriApp non rifà il rendering",
    search.applied === 0,
    `applyState chiamato ${search.applied} volte`
  );
  check("URL invariato dopo la chiusura", location.href.endsWith("/?mood=pioggia"), location.href);
}

// -- Scenario 3: indietro/avanti nella cronologia di ricerca ---------------
{
  const before = snapshot();
  history.pushState({ ftSearch: { albums: [{ t: 2 }] } }, "", "/?mood=sole");
  history.back();
  await tick();
  const after = snapshot();
  check("indietro fra due ricerche: nessun reload", after.hard === before.hard);
  check("indietro fra due ricerche: ScopriApp ripristina lo stato", search.applied === 1);
}

// -- Scenario 4: una vera navigazione fra pagine deve ancora passare dal router --
{
  const before = snapshot();
  history.pushState({ index: 1, scrollX: 0, scrollY: 0 }, "", "/scopri");
  document.dispatchEvent(new Event("astro:page-load")); // swap completato
  history.back(); // /scopri -> /?mood=pioggia : pathname diverso
  await tick();
  const after = snapshot();
  check(
    "navigazione fra pagine: il router di Astro la gestisce ancora",
    after.prep > before.prep,
    "la transizione di pagina non è partita"
  );
}

console.log(`\n${pass} verifiche superate, ${fail} fallite.`);
process.exit(BEFORE ? 0 : fail ? 1 : 0);
