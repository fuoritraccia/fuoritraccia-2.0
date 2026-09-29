/**
 * Le atmosfere di /scopri: quale si vede a che ora, e che nessuna si perda.
 *
 * Perché esiste: la schermata idle ne mostra quattro, scelte dall'ora del
 * telefono, e nasconde le altre dietro "Altre atmosfere". Sbagliare la
 * mappatura non rompe niente di visibile (escono comunque quattro card), e
 * un'atmosfera che non compare in nessun gruppo sparirebbe dal sito senza
 * che nessuno se ne accorga. Tiene anche il tetto di lunghezza dei `gloss`:
 * oltre ~36 caratteri, su un telefono, vengono troncati a metà parola.
 *
 * Usa il modulo REALE `src/data/atmospheres.js`, niente copie.
 */
import { ATMOSPHERES, FASCE_ORARIE, fasciaPerOra, atmosferePerOra } from "../src/data/atmospheres.js";

let fatte = 0;
let falliti = 0;
function verifica(nome, ok, extra = "") {
  fatte++;
  if (!ok) falliti++;
  console.log(`  ${ok ? "OK  " : "KO  "} ${nome}${extra ? `   ${extra}` : ""}`);
}

const CHIAVI = ATMOSPHERES.map((a) => a.key);
const alleOre = (h) => new Date(2026, 8, 30, h, 30);

console.log("\nLe fasce orarie");
const copertura = Array.from({ length: 24 }, (_, h) =>
  FASCE_ORARIE.filter((f) => (f.da < f.a ? h >= f.da && h < f.a : h >= f.da || h < f.a)).length
);
verifica("ogni ora del giorno sta in UNA fascia, né zero né due", copertura.every((n) => n === 1), JSON.stringify(copertura));
verifica(
  "ogni fascia ha quattro atmosfere diverse e tutte esistenti",
  FASCE_ORARIE.every((f) => f.chiavi.length === 4 && new Set(f.chiavi).size === 4 && f.chiavi.every((k) => CHIAVI.includes(k)))
);
verifica(
  "Pioggia sul vetro non è mai la consigliata (la malinconia non è un'ora)",
  FASCE_ORARIE.every((f) => f.chiavi[0] !== "malinconico")
);

console.log("\nLa mappatura concordata");
const ATTESA = { 7: "buonumore", 11: "concentrato", 15: "carica", 19: "rilassante", 22: "romantico", 23: "introspettivo", 0: "introspettivo", 3: "notturno" };
for (const [h, k] of Object.entries(ATTESA)) {
  verifica(`alle ${String(h).padStart(2, "0")}:30 la consigliata è ${k}`, fasciaPerOra(Number(h)).chiavi[0] === k);
}

console.log("\nNessuna si perde, a nessuna ora");
let sempreOtto = true;
let consigliataPrima = true;
for (let h = 0; h < 24; h++) {
  for (let giro = 0; giro < 20; giro++) {
    const r = atmosferePerOra(alleOre(h));
    const tutte = [...r.inVista, ...r.altre].map((a) => a.key);
    if (r.inVista.length !== 4 || r.altre.length !== 4 || new Set(tutte).size !== 8 || !CHIAVI.every((k) => tutte.includes(k))) sempreOtto = false;
    if (r.inVista[0].key !== r.consigliata) consigliataPrima = false;
  }
}
verifica("24 ore × 20 mescolamenti: sempre 4 in vista + 4 altre, tutte e otto", sempreOtto);
verifica("la consigliata è sempre la prima in vista", consigliataPrima);
const ordini = new Set(Array.from({ length: 30 }, () => atmosferePerOra(alleOre(22)).altre.map((a) => a.key).join(",")));
verifica("le altre quattro cambiano ordine fra una visita e l'altra", ordini.size > 1, `${ordini.size} ordini diversi su 30`);

console.log("\nLe descrizioni");
const lunghe = ATMOSPHERES.filter((a) => a.gloss.length > 36).map((a) => `${a.label} (${a.gloss.length})`);
verifica("nessuna descrizione oltre 36 caratteri", lunghe.length === 0, lunghe.join(", "));
verifica("nessun trattino lungo nei testi delle card", ATMOSPHERES.every((a) => !/[—–]/.test(a.label + a.gloss)));

console.log(`\n${fatte - falliti} verifiche superate, ${falliti} fallite.`);
process.exit(falliti ? 1 : 0);
