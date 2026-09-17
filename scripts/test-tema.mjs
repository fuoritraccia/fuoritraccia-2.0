// Il tema deve sopravvivere ai cambi pagina.
//
// IL DIFETTO CHE QUESTO TEST ESISTE PER IMPEDIRE. Allo swap, il router di Astro
// toglie TUTTI gli attributi da <html> e ricopia quelli del documento appena
// scaricato. Quel documento è HTML statico e `data-ft-tema` non ce l'ha,
// perché lo scrive uno script a runtime: risultato, il sito partiva scuro e
// tornava chiaro alla prima navigazione, mentre il Profilo continuava a dire
// "scuro" — perché la preferenza era giusta, era l'attributo a sparire.
// È il genere di cosa che la build non vede e che nessun test di rendering
// coglie, perché succede solo dopo una transizione vera.
//
// Qui si esegue il codice REALE: `window.__ftApplicaTema` viene estratto dal
// sorgente di BaseLayout.astro, non riscritto. Se qualcuno cambia l'ordine
// delle fonti o il default, questo test lo esegue com'è.
//
//   node scripts/test-tema.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const layout = fs.readFileSync(path.join(ROOT, "src", "layouts", "BaseLayout.astro"), "utf8");

let pass = 0;
let fail = 0;

function check(nome, condizione, dettaglio) {
  if (condizione) {
    pass++;
    console.log(`  OK   ${nome}`);
  } else {
    fail++;
    console.log(`  NO   ${nome}`);
    if (dettaglio) console.log(`       ${dettaglio}`);
  }
}

// --- estrazione del codice reale ---------------------------------------
const inizio = layout.indexOf("window.__ftApplicaTema = function () {");
if (inizio < 0) {
  console.error("Non trovo `window.__ftApplicaTema` in BaseLayout.astro.");
  process.exit(1);
}
const fine = layout.indexOf("\n    };", inizio);
const sorgenteFunzione = layout.slice(inizio, fine + "\n    };".length);

// --- finto ambiente browser --------------------------------------------
function ambiente({ url = "", sessione = {}, locale = {} } = {}) {
  const attributi = new Map();
  const meta = { content: "#efe4cf" };
  const storage = (dati) => ({
    getItem: (k) => (k in dati ? dati[k] : null),
    setItem: (k, v) => {
      dati[k] = String(v);
    },
    removeItem: (k) => {
      delete dati[k];
    },
  });

  const win = {
    location: { search: url },
    sessionStorage: storage({ ...sessione }),
    localStorage: storage({ ...locale }),
    URLSearchParams,
    JSON,
    document: {
      documentElement: {
        setAttribute: (k, v) => attributi.set(k, v),
        getAttribute: (k) => (attributi.has(k) ? attributi.get(k) : null),
        removeAttribute: (k) => attributi.delete(k),
      },
      querySelector: (sel) => (sel.includes("theme-color") ? { setAttribute: (_, v) => (meta.content = v) } : null),
    },
  };

  // Lo swap di Astro: via TUTTI gli attributi di <html>, poi arrivano quelli
  // del documento statico (che non contiene data-ft-tema).
  win.__swapAstro = () => attributi.clear();
  win.__tema = () => (attributi.has("data-ft-tema") ? attributi.get("data-ft-tema") : null);
  win.__themeColor = () => meta.content;

  // eslint-disable-next-line no-new-func
  const fabbrica = new Function(
    "window",
    "document",
    "location",
    "sessionStorage",
    "localStorage",
    "URLSearchParams",
    `${sorgenteFunzione}\nreturn window.__ftApplicaTema;`
  );
  win.applica = fabbrica(
    win,
    win.document,
    win.location,
    win.sessionStorage,
    win.localStorage,
    URLSearchParams
  );
  return win;
}

console.log("\n--- tema: priorità delle fonti ---\n");

{
  const w = ambiente();
  w.applica();
  check("nessuna preferenza → default scuro", w.__tema() === "scuro", `letto: ${w.__tema()}`);
  check("la barra del browser segue il fondo", w.__themeColor() === "#17120e", w.__themeColor());
}

{
  const w = ambiente({ locale: { fuoritraccia_settings: JSON.stringify({ lang: "it", tema: "chiaro" }) } });
  w.applica();
  check("preferenza salvata 'chiaro' batte il default", w.__tema() === "chiaro", `letto: ${w.__tema()}`);
  check("…e la barra del browser torna carta", w.__themeColor() === "#efe4cf", w.__themeColor());
}

{
  const w = ambiente({
    url: "?tema=scuro",
    locale: { fuoritraccia_settings: JSON.stringify({ tema: "chiaro" }) },
  });
  w.applica();
  check("?tema= batte la preferenza salvata (serve a /confronto-tema)", w.__tema() === "scuro");
}

{
  const w = ambiente({ sessione: { fuoritraccia_tema: "chiaro" } });
  w.applica();
  check("l'override di sessione batte il default", w.__tema() === "chiaro");
}

console.log("\n--- tema: sopravvive ai cambi pagina ---\n");

{
  const w = ambiente({ locale: { fuoritraccia_settings: JSON.stringify({ tema: "scuro" }) } });
  w.applica();
  check("prima del cambio pagina è scuro", w.__tema() === "scuro");

  w.__swapAstro();
  check(
    "lo swap di Astro cancella l'attributo (è il difetto di partenza)",
    w.__tema() === null,
    "se questo fallisce, Astro ha cambiato comportamento: rileggere la nota in BaseLayout"
  );

  // è quello che fa il listener `astro:after-swap` nello script di shell
  w.applica();
  check("dopo il riaggancio è di nuovo scuro", w.__tema() === "scuro", `letto: ${w.__tema()}`);
}

console.log("\n--- tema: il riaggancio è davvero registrato ---\n");

// Si cerca nel CODICE, non nei commenti: la prima versione di questo controllo
// pescava la parola "astro:page-load" dentro il commento che spiega perché NON
// si usa quell'evento, e falliva su codice giusto.
const codice = layout.replace(/^\s*\/\/.*$/gm, "");

check(
  "lo script di shell riapplica il tema su astro:after-swap",
  /astro:after-swap[\s\S]{0,200}__ftApplicaTema/.test(codice),
  "senza questo listener il tema si perde alla prima navigazione"
);
check(
  "il riaggancio NON è su astro:page-load (troppo tardi: si vedrebbe il lampo)",
  !/astro:page-load[\s\S]{0,160}__ftApplicaTema/.test(codice)
);

console.log(`\n${pass} verifiche superate, ${fail} fallite.\n`);
process.exit(fail ? 1 : 0);
