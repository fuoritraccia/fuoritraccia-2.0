// Test del gesto "swipe verso il basso per chiudere" di /scopri.
//
//   node scripts/test-scopri-swipe.mjs
//
// NON è un mock del gesto: estrae il corpo reale dell'effetto da
// ScopriApp.jsx (costanti e macchina a stati comprese) e lo esegue su un
// elemento finto, sparandogli sequenze di tocco realistiche. Se qualcuno
// cambia una soglia nel componente, questo test la vede.
//
// La cosa che deve valere sopra tutte: uno scroll normale non deve MAI
// chiamare preventDefault() né far chiudere l'evento. Prima era il contrario —
// `.scopri-stage` aveva `min-height` invece di `height`, quindi non scrollava
// mai davvero, `scrollTop` restava 0 e il gesto si armava ovunque.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src/components/islands/ScopriApp.jsx");

// --- estrazione del codice vero -----------------------------------------
const source = fs.readFileSync(SRC, "utf8");
const start = source.indexOf("const GRAB_ZONE");
const anchor = source.indexOf('el.addEventListener("touchcancel"', start);
if (start < 0 || anchor < 0) {
  throw new Error("Blocco del gesto non trovato in ScopriApp.jsx: il test va aggiornato.");
}
const body = source.slice(start, source.indexOf("\n", anchor) + 1);

// Sanity: il codice estratto deve contenere la macchina a stati, non altro.
for (const token of ["onStart", "onMove", "onEnd", "engaged", "preventDefault"]) {
  if (!body.includes(token)) throw new Error(`Estrazione incompleta: manca "${token}"`);
}

// --- ambiente finto ------------------------------------------------------
function makeStage({ scrollTop = 0, top = 0 } = {}) {
  const handlers = {};
  return {
    scrollTop,
    style: {},
    getBoundingClientRect: () => ({ top }),
    addEventListener: (type, fn) => (handlers[type] = fn),
    removeEventListener: () => {},
    _fire: (type, ev) => handlers[type] && handlers[type](ev),
    _handlers: handlers,
  };
}

function run(stage) {
  let closed = false;
  const closeEvent = () => {
    closed = true;
  };
  // setTimeout serve solo allo snap-back: qui è inerte.
  const fn = new Function("el", "closeEvent", "setTimeout", body);
  fn(stage, closeEvent, () => {});
  return () => closed;
}

let prevented = 0;
function touch(x, y) {
  return { clientX: x, clientY: y };
}
function ev(type, points, t) {
  const list = points.map(([x, y]) => touch(x, y));
  return {
    timeStamp: t,
    touches: type === "touchend" ? [] : list,
    changedTouches: list,
    preventDefault: () => prevented++,
  };
}

/**
 * Esegue un gesto: parte da (x0,y0), scende di `dist` px in `ms`,
 * in `steps` passi.
 */
function gesture(stage, { x0 = 200, y0 = 400, dx = 0, dist = 0, ms = 400, steps = 8 } = {}) {
  const isClosed = run(stage);
  prevented = 0;
  stage._fire("touchstart", ev("touchstart", [[x0, y0]], 0));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    stage._fire("touchmove", ev("touchmove", [[x0 + dx * p, y0 + dist * p]], ms * p));
  }
  stage._fire("touchend", ev("touchend", [[x0 + dx, y0 + dist]], ms));
  return { closed: isClosed(), prevented };
}

// --- prove ---------------------------------------------------------------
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

console.log("\n--- swipe di chiusura /scopri ---\n");

// 0. L'altra metà della correzione. Tutta la macchina a stati qui sotto si
// regge su `scrollTop`, che ha senso solo se `.scopri-stage` è un contenitore
// scrollabile di altezza fissa. Con `min-height` l'elemento cresce col
// contenuto, non scrolla mai, `scrollTop` resta 0 per sempre e il gesto si arma
// ovunque — il bug originale. Se qualcuno rimette min-height, questo fallisce.
{
  const css = fs.readFileSync(path.join(ROOT, "src/styles/global.css"), "utf8");
  const rule = /\.scopri-stage\s*\{[^}]*\}/.exec(css);
  const decl = rule ? rule[0] : "";
  check(
    ".scopri-stage ha un'altezza fissa (non min-height): scrollTop è reale",
    /\bheight:\s*100dvh/.test(decl) && !/min-height/.test(decl),
    decl.replace(/\s+/g, " ").slice(0, 90)
  );
}

// 1. Il caso che si era rotto: scroll normale in mezzo ai risultati.
{
  const r = gesture(makeStage({ scrollTop: 400 }), { dist: 220, ms: 500 });
  check("scroll nel mezzo dei risultati: non chiude", !r.closed);
  check("scroll nel mezzo dei risultati: non blocca lo scroll nativo", r.prevented === 0);
}

// 2. In cima, trascinamento corto: deve restare scroll, non gesto.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 500, dist: 40, ms: 250 });
  check("in cima, pull corto (40px < 56): non chiude", !r.closed);
  check("in cima, pull corto: non blocca lo scroll nativo", r.prevented === 0);
}

// 3. In cima, pull deciso e lungo: chiude.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 500, dist: 200, ms: 500 });
  check("in cima, pull lungo (200px): chiude", r.closed);
}

// 4. Dalla maniglia (zona alta), pull normale: chiude.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 40, dist: 150, ms: 400 });
  check("dalla maniglia (y=40), 150px: chiude", r.closed);
}

// 5. Dalla maniglia ma corto e lento: torna a posto.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 40, dist: 60, ms: 600 });
  check("dalla maniglia, 60px lento: non chiude", !r.closed);
}

// 6. Flick veloce e corto dalla maniglia: chiude per velocità.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 40, dist: 85, ms: 100, steps: 5 });
  check("flick veloce (85px in 100ms): chiude per velocità", r.closed);
}

// 7. La maniglia funziona anche se il contenuto è scrollato.
{
  const r = gesture(makeStage({ scrollTop: 900 }), { y0: 40, dist: 150, ms: 400 });
  check("dalla maniglia con contenuto scrollato: chiude", r.closed);
}

// 8. Gesto orizzontale: non è affar suo.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 500, dx: 220, dist: 60, ms: 400 });
  check("swipe orizzontale: non chiude", !r.closed);
  check("swipe orizzontale: non blocca il tocco", r.prevented === 0);
}

// 9. Verso l'alto: è scroll, punto.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 500, dist: -200, ms: 400 });
  check("trascinamento verso l'alto: non chiude", !r.closed);
  check("trascinamento verso l'alto: non blocca lo scroll", r.prevented === 0);
}

// 10. Due dita (pinch/zoom): mai.
{
  const stage = makeStage({ scrollTop: 0 });
  const isClosed = run(stage);
  prevented = 0;
  stage._fire("touchstart", ev("touchstart", [[100, 40], [200, 60]], 0));
  stage._fire("touchmove", ev("touchmove", [[100, 300], [200, 320]], 200));
  stage._fire("touchend", ev("touchend", [[100, 300]], 200));
  check("due dita: non chiude", !isClosed());
}

// 11. Quando il gesto si impegna davvero, LÌ deve bloccare lo scroll.
{
  const r = gesture(makeStage({ scrollTop: 0 }), { y0: 40, dist: 150, ms: 400 });
  check("gesto impegnato: blocca lo scroll nativo", r.prevented > 0, `prevented=${r.prevented}`);
}

console.log(`\n${pass} verifiche superate, ${fail} fallite.`);
process.exit(fail ? 1 : 0);
