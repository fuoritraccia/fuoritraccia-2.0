// La barra di Scopri: quando affina e quando ricomincia.
//
// È la decisione su cui poggia tutta la funzione, e ha una proprietà
// sgradevole: sbagliarla NON rompe niente in modo visibile. Si continua ad
// avere tre album, solo sbagliati — scrivere "Calcutta" su un thread "giornata
// al mare" restituisce musica da spiaggia vagamente Calcutta, che sembra il
// modello che non capisce invece di un instradamento sbagliato. Nessun errore,
// nessun log: per questo va tenuta ferma da un test.
//
// Si esegue il corpo REALE di `submitFree`, estratto da ScopriApp.jsx, con le
// euristiche vere (`detectSimilarity`, `looksLikeTitle` arrivano dal sorgente,
// non riscritte) e un `album-lookup` finto.
//
//   node scripts/test-affina.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Terminatori di riga normalizzati prima di estrarre. Su Windows un
// "git checkout" riscrive i file in CRLF, e le ancore usate qui sotto cercano
// un a capo singolo: smettono di trovare qualunque cosa. È successo davvero,
// subito dopo un merge — il codice era giusto e il test falliva per i
// terminatori di riga.
const source = fs
  .readFileSync(path.join(ROOT, "src", "components", "islands", "ScopriApp.jsx"), "utf8")
  .replace(new RegExp(String.fromCharCode(13) + String.fromCharCode(10), "g"), String.fromCharCode(10));

function estrai(dal, al, nome) {
  const i = source.indexOf(dal);
  const j = source.indexOf(al, i);
  if (i < 0 || j < 0) throw new Error(`Non trovo ${nome}: il test va aggiornato.`);
  return source.slice(i, j);
}

// --- le euristiche vere --------------------------------------------------
const detectSimilarity = new Function(
  "SIMILARITY_RE",
  estrai("function detectSimilarity(q) {", "\n}\n", "detectSimilarity") +
    "\n}\nreturn detectSimilarity;"
)(
  new Function(
    "return " +
      estrai("const SIMILARITY_RE =\n  ", ";\n", "SIMILARITY_RE").replace(
        "const SIMILARITY_RE =\n  ",
        ""
      )
  )()
);

const looksLikeTitle = new Function(
  "MOOD_WORDS_RE",
  estrai("function looksLikeTitle(q) {", "\n}\n", "looksLikeTitle") +
    "\n}\nreturn looksLikeTitle;"
)(
  new Function(
    "return " +
      estrai("const MOOD_WORDS_RE =\n  ", ";\n", "MOOD_WORDS_RE").replace(
        "const MOOD_WORDS_RE =\n  ",
        ""
      )
  )()
);

// --- il corpo vero di submitFree ----------------------------------------
const inizio =
  source.indexOf("async function submitFree() {") + "async function submitFree() {".length;
const fine = source.indexOf("\n  }", inizio);
const corpo = source.slice(inizio, fine);
for (const token of ["detectSimilarity", "looksLikeTitle", "chiediLookup", "aggiungiVincolo"]) {
  if (!corpo.includes(token)) throw new Error(`Estrazione incompleta: manca "${token}"`);
}

const PARAMS = [
  "query", "avviaRicercaLibera", "lastSearchRef", "hasResults", "source",
  "detectSimilarity", "looksLikeTitle", "aggiungiVincolo", "setLoading", "chiediLookup",
];
const submit = new Function(...PARAMS, `return (async () => {${corpo}})();`);

/**
 * @param testo   quello che l'utente scrive
 * @param vivo    c'è una ricerca con risultati a schermo?
 * @param lookup  la risposta finta di album-lookup (null = irraggiungibile)
 */
async function esegui(testo, { vivo = true, lookup = { mode: "mood" }, src = "web" } = {}) {
  const esito = { azione: null, arg: null, opts: null, reteUsata: false };
  await submit(
    testo,
    (q, opts) => {
      esito.azione = "ricerca";
      esito.arg = q;
      esito.opts = opts || {};
    },
    { current: vivo ? { promptText: "giornata al mare" } : null },
    vivo,
    src,
    detectSimilarity,
    looksLikeTitle,
    (t) => {
      esito.azione = "vincolo";
      esito.arg = t;
    },
    () => {},
    async () => {
      esito.reteUsata = true;
      return lookup;
    }
  );
  return esito;
}

let ok = 0;
let ko = 0;
function check(nome, cond, extra = "") {
  if (cond) {
    ok++;
    console.log(`  OK   ${nome}`);
  } else {
    ko++;
    console.log(`  NO   ${nome}${extra ? " — " + extra : ""}`);
  }
}

console.log("\nSenza un thread vivo la barra cerca, come ha sempre fatto:\n");
{
  const r = await esegui("post punk inglese anni 80", { vivo: false });
  check("nessun risultato a schermo → ricerca nuova", r.azione === "ricerca", r.azione);
  check("…e non interroga album-lookup due volte", r.reteUsata === false);
}
{
  const r = await esegui("più ruvido", { vivo: true, src: "favorites" });
  check("in modalità 'dai tuoi salvati' resta una ricerca", r.azione === "ricerca", r.azione);
}

console.log("\nCon un thread vivo, il classificatore decide:\n");
{
  const r = await esegui("Calcutta", { lookup: { mode: "artist", artist: "Calcutta" } });
  check("un ARTISTA fa partire una ricerca nuova", r.azione === "ricerca", r.azione);
  check("…e il lookup già pagato viene passato avanti", r.opts && r.opts.lookupGia != null);
}
{
  const r = await esegui("OK Computer", {
    lookup: { mode: "exact", album: { artist: "Radiohead", title: "OK Computer" } },
  });
  check("un DISCO preciso fa partire una ricerca nuova", r.azione === "ricerca", r.azione);
}
{
  const r = await esegui("più ruvido", { lookup: { mode: "mood" } });
  check("una correzione di rotta AFFINA", r.azione === "vincolo", r.azione);
  check("…col testo digitato come vincolo", r.arg === "più ruvido", String(r.arg));
}
{
  const r = await esegui("qualcosa di più energico");
  check(
    "una frase palesemente di mood affina senza chiamare la rete",
    r.azione === "vincolo" && r.reteUsata === false,
    `${r.azione}, rete: ${r.reteUsata}`
  );
}
{
  const r = await esegui("simile a Radiohead");
  check(
    "«simile a X» è una ricerca nuova, e non costa una chiamata",
    r.azione === "ricerca" && r.reteUsata === false,
    `${r.azione}, rete: ${r.reteUsata}`
  );
}

console.log("\nQuando la classificazione non arriva, si sceglie il ramo prudente:\n");
{
  const r = await esegui("Banzai", { lookup: null });
  check(
    "album-lookup irraggiungibile → affina, non butta via il thread",
    r.azione === "vincolo",
    r.azione
  );
}

console.log(`\n${ok} verifiche superate, ${ko} fallite.\n`);
process.exit(ko ? 1 : 0);
