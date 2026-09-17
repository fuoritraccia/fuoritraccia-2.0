// Test del congedo della schermata di benvenuto.
//
//   node scripts/test-splash.mjs
//
// Estrae il blocco REALE da BaseLayout.astro (soglie comprese) e lo esegue su
// un orologio finto, sparandogli le sequenze di eventi che capitano davvero.
//
// La verifica che conta più di tutte: **lo splash si chiude sempre**. Se resta
// su, il sito è inutilizzabile — quindi il tetto massimo deve scattare anche
// quando non arriva nessun segnale.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src/layouts/BaseLayout.astro");

// --- estrazione del codice vero -----------------------------------------
const source = fs.readFileSync(SRC, "utf8");
const start = source.indexOf("var SPLASH_MIN");
const endAnchor = source.indexOf("setTimeout(chiudiSplash, SPLASH_MAX);", start);
if (start < 0 || endAnchor < 0) {
  throw new Error("Blocco dello splash non trovato in BaseLayout.astro: il test va aggiornato.");
}
const body = source.slice(start, source.indexOf("\n", endAnchor) + 1);
for (const t of ["chiudiSplash", "forseChiudi", "ft:home-ready", "ft:cover-settled", "SPLASH_MAX"]) {
  if (!body.includes(t)) throw new Error(`Estrazione incompleta: manca "${t}"`);
}

// --- orologio e DOM finti -------------------------------------------------
function scenario({ pathname = "/home", eventi = [], finoA = 10000 } = {}) {
  let ora = 0;
  const timers = [];
  const classi = new Set(["ft-splash-on"]);
  const winHandlers = {};
  const docHandlers = {};

  const env = {
    Date: { now: () => ora },
    setTimeout: (fn, ms) => timers.push({ at: ora + (ms || 0), fn }),
    document: {
      documentElement: {
        classList: {
          add: (...c) => c.forEach((x) => classi.add(x)),
          remove: (...c) => c.forEach((x) => classi.delete(x)),
          contains: (c) => classi.has(c),
        },
      },
      addEventListener: (t, fn) => (docHandlers[t] = fn),
    },
    window: { addEventListener: (t, fn) => (winHandlers[t] = fn) },
    location: { pathname },
  };

  const fn = new Function(
    "Date", "setTimeout", "document", "window", "location",
    body
  );
  fn(env.Date, env.setTimeout, env.document, env.window, env.location);

  // avanza il tempo un millisecondo per volta, sparando eventi e timer
  let chiusoA = null;
  const daSparare = [...eventi].sort((a, b) => a.t - b.t);
  for (ora = 0; ora <= finoA; ora++) {
    while (daSparare.length && daSparare[0].t === ora) {
      const e = daSparare.shift();
      const h = winHandlers[e.nome] || docHandlers[e.nome];
      if (h) h();
    }
    for (const timer of timers.filter((x) => !x.done && x.at <= ora)) {
      timer.done = true;
      timer.fn();
    }
    if (chiusoA === null && classi.has("ft-splash-off")) chiusoA = ora;
  }
  return { chiusoA, ancoraVisibile: classi.has("ft-splash-on") };
}

const copertine = (n, aPartireDa = 0, passo = 30) =>
  Array.from({ length: n }, (_, i) => ({ t: aPartireDa + i * passo, nome: "ft:cover-settled" }));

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

console.log("\n--- congedo della schermata di benvenuto ---\n");

// 1. IL CASO CRITICO: non arriva niente. Deve chiudersi lo stesso.
{
  const r = scenario({ eventi: [] });
  check("nessun segnale: si chiude comunque al tetto massimo", r.chiusoA !== null, "MAI CHIUSA");
  check("nessun segnale: entro 2500ms", r.chiusoA !== null && r.chiusoA <= 2500, `chiusa a ${r.chiusoA}`);
  check("nessun segnale: il nodo viene rimosso dopo la dissolvenza", !r.ancoraVisibile);
}

// 2. Tutto pronto subito: non deve sparire prima del minimo.
{
  const r = scenario({
    eventi: [{ t: 50, nome: "ft:home-ready" }, ...copertine(4, 60, 10)],
  });
  check("tutto pronto a 100ms: NON sparisce prima del minimo", r.chiusoA >= 600, `chiusa a ${r.chiusoA}`);
  check("tutto pronto a 100ms: si chiude appena scaduto il minimo", r.chiusoA <= 640, `chiusa a ${r.chiusoA}`);
}

// 3. Righe pronte ma poche copertine: aspetta, poi cede al massimo.
{
  const r = scenario({
    eventi: [{ t: 100, nome: "ft:home-ready" }, ...copertine(2, 200, 50)],
  });
  check("solo 2 copertine su 4: non si chiude al minimo", r.chiusoA > 700, `chiusa a ${r.chiusoA}`);
  check("solo 2 copertine su 4: cede al tetto massimo", r.chiusoA >= 2500 && r.chiusoA <= 2560, `chiusa a ${r.chiusoA}`);
}

// 4. Copertine sì, righe no (dati non arrivati): stessa cosa.
{
  const r = scenario({ eventi: copertine(8, 100, 20) });
  check("copertine senza ft:home-ready: cede al tetto massimo", r.chiusoA >= 2500, `chiusa a ${r.chiusoA}`);
}

// 5. Caso realistico su rete media.
{
  const r = scenario({
    eventi: [{ t: 400, nome: "ft:home-ready" }, ...copertine(6, 450, 120)],
  });
  check("rete media: si chiude quando è pronta davvero", r.chiusoA >= 600 && r.chiusoA <= 1100, `chiusa a ${r.chiusoA}`);
}

// 6. Pagina diversa dalla Home: nessuna copertina da attendere.
{
  const r = scenario({
    pathname: "/libreria",
    eventi: [{ t: 120, nome: "astro:page-load" }],
  });
  check("pagina non-Home: si chiude poco dopo il minimo", r.chiusoA >= 600 && r.chiusoA <= 800, `chiusa a ${r.chiusoA}`);
}

// 7. La Home NON deve prendere la scorciatoia della pagina non-Home.
//    Dal 2026-09-16 la Home sta su "/home": su "/" c'è Scopri, che i segnali
//    attesi dallo splash non li emette proprio — infatti il caso 8 verifica
//    che lì la scorciatoia si prenda.
{
  const r = scenario({
    pathname: "/home",
    eventi: [{ t: 120, nome: "astro:page-load" }],
  });
  check("Home senza dati: NON usa la scorciatoia, aspetta il massimo", r.chiusoA >= 2500, `chiusa a ${r.chiusoA}`);
}

// 8. La pagina d'atterraggio è Scopri, non la Home: niente `ft:home-ready`,
//    niente copertine nello stato idle. Se lo splash la trattasse come la
//    vecchia Home resterebbe su fino al tetto dei 2500ms a ogni prima visita —
//    che è esattamente ciò che si sarebbe rotto spostando le rotte.
{
  const r = scenario({
    pathname: "/",
    eventi: [{ t: 120, nome: "astro:page-load" }],
  });
  check(
    "atterraggio (Scopri su /): si chiude poco dopo il minimo",
    r.chiusoA >= 600 && r.chiusoA <= 800,
    `chiusa a ${r.chiusoA}`
  );
}

console.log(`\n${pass} verifiche superate, ${fail} fallite.`);
process.exit(fail ? 1 : 0);
