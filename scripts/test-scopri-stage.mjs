// Guardie sulla geometria dello stage di Scopri (la pagina d'atterraggio, "/").
//
// SOSTITUISCE scripts/test-scopri-swipe.mjs. Quel test provava lo
// swipe-to-close con sequenze di tocco vere, e faceva bene: il gesto era
// fragile e non doveva mai rubare lo scroll dei risultati. Ma il gesto non
// esiste più — da quando Scopri è la porta d'ingresso, "chiudi" non ha un
// oggetto — e un test senza soggetto è peggio di nessun test: passa sempre e
// racconta di una funzione che non c'è.
//
// Quello che resta da difendere è la geometria, che è sopravvissuta al gesto:
//
//  1. `.scopri-stage` deve avere `height`, non `min-height`. Con `min-height`
//     l'elemento cresce col contenuto e non scrolla mai (scrolla il body): lo
//     snapshot della view transition diventa alto quanto la pagina, e la
//     salita da sotto — che è rimasta, ed è l'ingresso al sito — si vede solo
//     per la coda, sembrando uno scroll qualunque. È la riga più fragile di
//     tutta la schermata.
//
//  2. La barra di ricerca sticky deve fermarsi SOTTO la barra del marchio, non
//     a `top: 0`. Con 0 le due si sovrappongono e il logotipo sparisce dietro
//     il campo di ricerca appena si scorre.
//
// Esecuzione: node scripts/test-scopri-stage.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = fs.readFileSync(path.join(ROOT, "src", "styles", "global.css"), "utf8");

let passate = 0;
let fallite = 0;

function verifica(nome, condizione, dettaglio) {
  if (condizione) {
    passate++;
    console.log(`  OK   ${nome}`);
  } else {
    fallite++;
    console.log(`  NO   ${nome}`);
    if (dettaglio) console.log(`       ${dettaglio}`);
  }
}

/** Il corpo di una regola CSS, cercata per selettore esatto a inizio riga. */
function corpoRegola(selettore) {
  const re = new RegExp(`^\\${selettore}\\s*\\{([^}]*)\\}`, "m");
  const m = re.exec(css);
  return m ? m[1] : null;
}

console.log("\n--- geometria dello stage /scopri ---\n");

const stage = corpoRegola(".scopri-stage");
verifica(".scopri-stage esiste in global.css", Boolean(stage));
verifica(
  ".scopri-stage ha un'altezza fissa, non min-height",
  Boolean(stage) && /\bheight:\s*100dvh/.test(stage) && !/min-height/.test(stage),
  stage ? stage.trim().replace(/\s+/g, " ") : ""
);
verifica(
  ".scopri-stage è il contenitore che scrolla",
  Boolean(stage) && /overflow-y:\s*auto/.test(stage)
);

const topbar = corpoRegola(".scopri-topbar");
verifica(".scopri-topbar esiste", Boolean(topbar));
verifica(
  ".scopri-topbar è sticky (occupa il suo spazio, niente padding compensativi)",
  Boolean(topbar) && /position:\s*sticky/.test(topbar)
);
verifica(
  ".scopri-topbar è alta --scopri-topbar-h + la safe area",
  Boolean(topbar) &&
    /height:\s*calc\(var\(--scopri-topbar-h\)\s*\+\s*env\(safe-area-inset-top\)\)/.test(topbar)
);

const header = corpoRegola(".scopri-stage-header");
verifica(".scopri-stage-header esiste", Boolean(header));
verifica(
  "la barra di ricerca sticky si ferma SOTTO la barra del marchio, non a top:0",
  Boolean(header) && /top:\s*calc\(var\(--scopri-topbar-h\)/.test(header),
  header ? header.trim().replace(/\s+/g, " ").slice(0, 120) : ""
);

// La schermata non deve più contenere il gesto: se qualcuno lo reintroduce
// senza rimettere anche una prova, meglio saperlo.
const scopri = fs.readFileSync(
  path.join(ROOT, "src", "components", "islands", "ScopriApp.jsx"),
  "utf8"
);
verifica(
  "nessuno swipe-to-close rimasto orfano in ScopriApp",
  !/closeEvent/.test(scopri),
  "se il gesto torna, torni anche un test che lo provi davvero"
);

console.log(`\n${passate} verifiche superate, ${fallite} fallite.\n`);
process.exit(fallite ? 1 : 0);
