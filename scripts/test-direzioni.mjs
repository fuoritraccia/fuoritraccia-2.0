// Test della guardia che accende le "direzioni musicali" di /scopri.
//
//   node scripts/test-direzioni.mjs
//
// Perché esiste: il difetto che copre era SILENZIOSO. Le direzioni non si
// accendevano mai da una ricerca digitata, e il sito non lo diceva in nessun
// modo — dava tre album plausibili, sempre gli stessi, e sembrava il modello a
// essere povero. Segnalato dall'utente così: «ho cercato 10 volte "giornata di
// sole in spiaggia" e non è uscito mai qualcosa di reggae».
//
// La causa: la guardia usava `looksLikeTitle`, che è un pre-filtro volutamente
// generoso ("vale la pena chiedere ad album-lookup?"). Su "giornata di sole in
// spiaggia" risponde true — 5 parole, nessuna parola di MOOD_WORDS_RE — quindi
// la frase passava per un titolo e la fase 1 veniva saltata.
//
// Non è un mock: estrae da ScopriApp.jsx il corpo reale di
// `avviaRicercaLibera`, la riga reale della guardia e le euristiche reali.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src/components/islands/ScopriApp.jsx");
const source = fs.readFileSync(SRC, "utf8");

function estrai(dal, al, nome) {
  const i = source.indexOf(dal);
  const j = source.indexOf(al, i);
  if (i < 0 || j < 0) throw new Error(`Non trovato in ScopriApp.jsx: ${nome} — il test va aggiornato.`);
  return source.slice(i, j);
}

// --- euristiche vere (SIMILARITY_RE, detectSimilarity, MOOD_WORDS_RE, looksLikeTitle)
const euristiche = estrai("const SIMILARITY_RE", "function normStr", "euristiche d'intento");
const { detectSimilarity, looksLikeTitle } = new Function(
  euristiche + "\nreturn { detectSimilarity, looksLikeTitle };"
)();

// --- la riga vera della guardia
const rigaGuardia = estrai("const richiestaVaga =", "\n", "guardia richiestaVaga");
const richiestaVaga = new Function(
  "artistOnly",
  "atmoKey",
  "vaga",
  rigaGuardia + "\nreturn richiestaVaga;"
);

// --- il corpo vero di avviaRicercaLibera
const inizio = source.indexOf("} = {}) {", source.indexOf("async function avviaRicercaLibera(")) + "} = {}) {".length;
const fine = source.lastIndexOf("\n  }", source.indexOf("function submitFree()"));
if (inizio < "} = {}) {".length || fine < 0) {
  throw new Error("Corpo di avviaRicercaLibera non trovato: il test va aggiornato.");
}
const corpo = source.slice(inizio, fine);
// `chiediLookup` ha preso il posto della fetch inline: la classificazione la
// usano in due (l'avvio di una ricerca e la barra quando un thread è vivo), e
// duplicarla avrebbe significato vederle divergere.
for (const token of ["detectSimilarity", "looksLikeTitle", "chiediLookup", "vaga: true"]) {
  if (!corpo.includes(token)) throw new Error(`Estrazione incompleta: manca "${token}"`);
}

const PARAMS = [
  "q", "label", "histMode", "lookupGia",
  "setSource", "setActiveAtmo", "setActiveFilters", "setAvvisoVincoli",
  "showMonoliti", "detectSimilarity", "looksLikeTitle", "runSearch",
  "reqIdRef", "setLoading", "setError", "setExpandedKey", "scrollPendingRef", "setViewNonce",
  "chiediLookup",
];
const avvia = new Function(...PARAMS, `return (async () => {${corpo}})();`);

/** Esegue il percorso reale con una risposta finta di album-lookup. */
async function esegui(q, { lookup = { mode: "mood", album: null }, label = q, histMode = "push" } = {}) {
  const chiamate = [];
  const noop = () => {};
  await avvia(
    q, label, histMode, null,
    noop, noop, noop, noop,
    (h) => chiamate.push({ tipo: "monoliti", histMode: h }),
    detectSimilarity, looksLikeTitle,
    (prompt, opts) => chiamate.push({ tipo: "runSearch", prompt, opts: opts || {} }),
    { current: 0 }, noop, noop, noop, { current: false }, noop,
    // `chiediLookup` non lancia mai: un guasto di rete torna come `null`, ed è
    // il caso "irraggiungibile" che serve a questo test.
    async () => (lookup === "errore" ? null : lookup)
  );
  return chiamate;
}

// --- verifiche -----------------------------------------------------------
let ok = 0, ko = 0;
function check(nome, cond, extra = "") {
  if (cond) { ok++; console.log(`  OK   ${nome}`); }
  else { ko++; console.log(`  FALLITO   ${nome}${extra ? " — " + extra : ""}`); }
}

console.log("\nLa trappola che ha causato il difetto (deve restare vera):");
for (const frase of ["giornata di sole in spiaggia", "giornata al mare", "cena romantica", "tramonto"]) {
  check(`looksLikeTitle("${frase}") è true: NON usabile come guardia`, looksLikeTitle(frase) === true);
}

console.log("\nLa guardia non deve dipendere da quell'euristica:");
check(
  "la riga della guardia non nomina looksLikeTitle",
  !rigaGuardia.includes("looksLikeTitle"),
  rigaGuardia.trim()
);
check("richiesta vaga dichiarata → direzioni accese", richiestaVaga("", "", true) === true);
check("richiesta non vaga → direzioni spente", richiestaVaga("", "", false) === false);
check("atmosfera → direzioni accese comunque", richiestaVaga("", "mare", false) === true);
check("ricerca per artista → direzioni spente", richiestaVaga("Calcutta", "", true) === false);

console.log("\nPercorso reale, dalla barra di ricerca:");
{
  const c = await esegui("giornata di sole in spiaggia");
  const r = c.find((x) => x.tipo === "runSearch");
  check("«giornata di sole in spiaggia» arriva a runSearch", !!r);
  check("…ed è marcata vaga: le direzioni si accendono", r && r.opts.vaga === true);
  check("…senza artistOnly né pin", r && !r.opts.artistOnly && !r.opts.pin);
}
{
  const c = await esegui("giornata al mare");
  const r = c.find((x) => x.tipo === "runSearch");
  check("«giornata al mare» (l'esempio nei commenti) è vaga", r && r.opts.vaga === true);
}
{
  const c = await esegui("album di Calcutta", { lookup: { mode: "artist", artist: "Calcutta" } });
  const r = c.find((x) => x.tipo === "runSearch");
  check("richiesta per artista: artistOnly valorizzato", r && r.opts.artistOnly === "Calcutta");
  check("richiesta per artista: NON vaga", r && r.opts.vaga !== true);
}
{
  const lookup = { mode: "exact", album: { artist: "Gazzelle", title: "Superbattito" } };
  const c = await esegui("Superbattito Gazzelle", { lookup });
  const r = c.find((x) => x.tipo === "runSearch");
  check("disco preciso: pin valorizzato", r && r.opts.pin && r.opts.pin.title === "Superbattito");
  check("disco preciso: NON vaga", r && r.opts.vaga !== true);
}
{
  const c = await esegui("qualcosa di simile a Ok Computer");
  const r = c.find((x) => x.tipo === "runSearch");
  check("«simile a X»: esclude il riferimento", r && r.opts.exclude === "Ok Computer");
  check("«simile a X»: NON vaga (la direzione l'ha data l'utente)", r && r.opts.vaga !== true);
}
{
  const c = await esegui("giornata di sole in spiaggia", { lookup: "errore" });
  const r = c.find((x) => x.tipo === "runSearch");
  check("album-lookup irraggiungibile: resta vaga, non si spegne nulla", r && r.opts.vaga === true);
}

console.log("\nStesso percorso arrivando da un link (Home, ?mood=):");
{
  const c = await esegui("giornata di sole in spiaggia", { label: "", histMode: "replace" });
  const r = c.find((x) => x.tipo === "runSearch");
  check("dalla Home la richiesta è vaga come dalla barra", r && r.opts.vaga === true);
  check("…e non aggiunge una voce di history", r && r.opts.history === "replace");
  check("…e tiene l'etichetta vuota voluta dall'avvio", r && r.opts.label === "");
}
{
  const c = await esegui("album di Calcutta", {
    lookup: { mode: "artist", artist: "Calcutta" },
    label: "",
    histMode: "replace",
  });
  const r = c.find((x) => x.tipo === "runSearch");
  check("dalla Home anche la ricerca per artista è classificata", r && r.opts.artistOnly === "Calcutta");
}

console.log(`\n${ok} verifiche superate, ${ko} fallite.\n`);
process.exit(ko ? 1 : 0);
