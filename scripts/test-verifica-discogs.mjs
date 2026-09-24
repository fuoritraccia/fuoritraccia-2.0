/**
 * La verifica Discogs ha TRE esiti, non due, e questo test tiene il punto.
 *
 * Perche' esiste: da quando la verifica ha un budget complessivo
 * (DISCOGS_BUDGET_MS), un album puo' arrivare a schermo senza essere stato
 * controllato. Finche' "non controllato" e "confermato" erano lo stesso
 * `true`, quel caso era invisibile: il sito prometteva "mai un album
 * inventato" e non aveva piu' modo di mantenerlo quando Discogs era lento.
 * Adesso gli incerti entrano SOLO per arrivare a tre, e sbagliare questa
 * regola non rompe niente in modo visibile — escono lo stesso tre album,
 * solo non verificati. E' esattamente il tipo di difetto che va tenuto fermo
 * da un test.
 *
 * Come: si esegue il codice REALE di `api/gemini.js`, ritagliato dal
 * sorgente, contro un Discogs finto che si puo' rendere lento o guasto a
 * comando. Niente rete, niente chiavi.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// I terminatori si normalizzano prima di ritagliare: su Windows un checkout
// riscrive i file in CRLF e un'ancora che contiene un a capo smette di
// trovare qualunque cosa. E' gia' successo, vedi CLAUDE.md.
const src = fs.readFileSync(path.join(RADICE, "api/gemini.js"), "utf-8").replace(/\r\n/g, "\n");

const FINE = '\n  return "no";\n}\n';
const da = src.indexOf("const DISCOGS_TIMEOUT_MS");
const a = src.indexOf(FINE);
if (da < 0 || a < 0) throw new Error("Non trovo verifyWithDiscogs in api/gemini.js");

const fabbrica = new Function(
  "fetch", "console", "setTimeout", "clearTimeout", "AbortController",
  src.slice(da, a + FINE.length) + "\nreturn { verifyWithDiscogs, MINIMO_ALBUM };"
);

// Il filtro del punto di chiamata, preso anch'esso dal sorgente vero.
const daF = src.indexOf("let quotaIncerti");
const aF = src.indexOf("responseText = JSON.stringify(parsedData);");
if (daF < 0 || aF < 0) throw new Error("Non trovo il filtro degli album in api/gemini.js");
const filtra = new Function(
  "albums", "esiti", "MINIMO_ALBUM",
  "const parsedData = { albums };\n" + src.slice(daF, aF) + "\nreturn parsedData.albums;"
);

// --- Discogs finto ---------------------------------------------------------
let regole = {};
let ritardo = 0;
const fetchFinto = (url, opt) =>
  new Promise((ok, ko) => {
    const q = decodeURIComponent(new URL(url).searchParams.get("q") || "");
    const esito = regole[q] ?? regole["*"] ?? "assente";
    const t = setTimeout(() => {
      if (esito === "errore") return ok({ ok: false });
      ok({ ok: true, json: async () => ({ results: esito === "trovato" ? [{ id: 1 }] : [] }) });
    }, ritardo);
    // Un fetch finto che ignora l'abort mente sui timeout: sembrerebbero non
    // funzionare quando invece funzionano.
    if (opt?.signal) {
      const annulla = () => { clearTimeout(t); ko(Object.assign(new Error("aborted"), { name: "AbortError" })); };
      if (opt.signal.aborted) return annulla();
      opt.signal.addEventListener("abort", annulla);
    }
  });

const { verifyWithDiscogs, MINIMO_ALBUM } = fabbrica(
  fetchFinto, { warn() {}, log() {} }, setTimeout, clearTimeout, AbortController
);

let falliti = 0;
let fatte = 0;
function verifica(nome, ok, extra = "") {
  fatte++;
  if (!ok) falliti++;
  console.log(`  ${ok ? "OK  " : "KO  "} ${nome}${extra ? `   ${extra}` : ""}`);
}

const CINQUE = ["A", "B", "C", "D", "E"].map((x) => ({ artist: x, title: `Disco ${x}` }));

console.log("\nI tre esiti");
regole = { "Gazzelle Superbattito": "trovato", "*": "assente" }; ritardo = 0;
verifica("un disco vero da' 'si'", (await verifyWithDiscogs("Gazzelle", "Superbattito", "tok", Date.now() + 3500)) === "si");
verifica("un disco inventato da' 'no'", (await verifyWithDiscogs("Tizio", "Album Inesistente", "tok", Date.now() + 3500)) === "no");
regole = { "*": "errore" };
verifica("Discogs guasto da' 'boh', non 'no'", (await verifyWithDiscogs("Tizio", "Qualcosa", "tok", Date.now() + 3500)) === "boh");
verifica("budget finito da' 'boh', non 'no'", (await verifyWithDiscogs("Tizio", "Qualcosa", "tok", Date.now() - 1)) === "boh");
verifica("senza token si salta la verifica", (await verifyWithDiscogs("Tizio", "Qualcosa", "", Date.now() + 3500)) === "si");

console.log("\nDiscogs lentissimo: il budget scade");
regole = { "*": "assente" }; ritardo = 5000;
const avvio = Date.now();
const scadenza = Date.now() + 3500;
const esitiLenti = await Promise.all(CINQUE.map((a) => verifyWithDiscogs(a.artist, a.title, "tok", scadenza)));
const durata = Date.now() - avvio;
verifica("nessun album risulta verificato", esitiLenti.every((e) => e === "boh"), JSON.stringify(esitiLenti));
verifica("la verifica sta dentro il budget", durata < 4200, `${durata}ms`);
const tenuti = filtra(CINQUE, esitiLenti, MINIMO_ALBUM).map((x) => x.artist).join(",");
verifica("restano tre album, non zero e non cinque", tenuti.split(",").length === 3, tenuti);
verifica("nell'ordine del modello", tenuti === "A,B,C");

console.log("\nChi passa e chi no");
verifica("cinque verificati passano tutti e cinque (due restano riserve)",
  filtra(CINQUE, ["si", "si", "si", "si", "si"], MINIMO_ALBUM).length === 5);
verifica("con tre sicuri, gli incerti NON passano",
  filtra(CINQUE, ["si", "boh", "si", "si", "boh"], MINIMO_ALBUM).map((x) => x.artist).join(",") === "A,C,D");
verifica("con un solo sicuro entrano i due incerti che servono, non quattro",
  filtra(CINQUE, ["boh", "si", "boh", "boh", "boh"], MINIMO_ALBUM).map((x) => x.artist).join(",") === "A,B,C");
verifica("un album inventato se ne va sempre, anche restando a mani quasi vuote",
  filtra(CINQUE, ["no", "no", "no", "no", "si"], MINIMO_ALBUM).map((x) => x.artist).join(",") === "E");

console.log(`\n${fatte - falliti} verifiche superate, ${falliti} fallite.`);
process.exit(falliti ? 1 : 0);
