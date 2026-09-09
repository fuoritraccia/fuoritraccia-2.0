// Endpoint di diagnosi — SOLO per capire perché una funzione fallisce su
// Vercel. Non ha un gemello in netlify/functions/: è uno strumento di triage
// per questa piattaforma, non parte del sito. Togliilo quando non serve più.
//
//   GET /api/diag
//
// Risponde a tre domande in una richiesta sola, che altrimenti richiedono tre
// giri nella dashboard:
//   1. su che RUNTIME gira questa funzione (Node o Edge)
//   2. quali variabili d'ambiente VEDE davvero (solo sì/no, mai i valori)
//   3. se `@google/genai` si importa davvero qui dentro
//
// Non stampa MAI il contenuto di una chiave: solo `true/false` e la lunghezza,
// che basta a distinguere "assente" da "presente ma troncata/con spazi".

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

/**
 * Impronta della chiave: sha256 troncato. Serve SOLO a rispondere a "quella su
 * Vercel è la stessa chiave che ho in locale?" — si confrontano le due impronte
 * senza che nessuno debba stampare o incollare il segreto da nessuna parte.
 * È irreversibile: da qui non si risale alla chiave.
 */
async function impronta(valore) {
  try {
    const { createHash } = await import("node:crypto");
    return createHash("sha256").update(valore).digest("hex").slice(0, 12);
  } catch {
    return null; // niente crypto (Edge): l'impronta è un di più, non blocca
  }
}

/** true/false + lunghezza + impronta, senza mai esporre il valore. */
async function envInfo(name) {
  const v = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (v === undefined) return { presente: false };
  const s = String(v);
  return {
    presente: true,
    lunghezza: s.length,
    // spazi o a capo incollati per sbaglio sono una causa classica di 401/500
    spaziAiBordi: s !== s.trim(),
    impronta: await impronta(s),
  };
}

export default async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === "OPTIONS") return res.status(200).send("");

  // Su Edge Runtime `process` non esiste (o non ha `versions.node`): è questo
  // che distingue i due ambienti senza doverlo chiedere alla dashboard.
  const isNode =
    typeof process !== "undefined" && Boolean(process.versions && process.versions.node);

  // L'import di @google/genai è un sospettato serio: il pacchetto ha una
  // exports map con una condizione `browser` che su Edge risolverebbe la build
  // web invece di quella Node. Qui si vede se si carica e cosa esporta.
  let genai;
  try {
    const mod = await import("@google/genai");
    genai = {
      importato: true,
      esportaGoogleGenAI: typeof mod.GoogleGenAI === "function",
    };
  } catch (e) {
    genai = { importato: false, errore: e && e.message, codice: e && e.code };
  }

  // `Buffer` è un globale Node: se manca, siamo su Edge e `readBody()` in
  // gemini.js esploderebbe proprio lì.
  const bufferDisponibile = typeof Buffer !== "undefined";

  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(
    JSON.stringify(
      {
        runtime: isNode ? "nodejs" : "edge",
        node: isNode ? process.versions.node : null,
        bufferDisponibile,
        vercel: {
          ambiente: process?.env?.VERCEL_ENV || null, // production | preview | development
          regione: process?.env?.VERCEL_REGION || null,
          url: process?.env?.VERCEL_URL || null,
        },
        variabili: {
          GEMINI_API_KEY: await envInfo("GEMINI_API_KEY"),
          DISCOGS_TOKEN: await envInfo("DISCOGS_TOKEN"),
          GEMINI_MODEL: await envInfo("GEMINI_MODEL"),
          PUBLIC_SUPABASE_URL: await envInfo("PUBLIC_SUPABASE_URL"),
          SUPABASE_SERVICE_ROLE_KEY: await envInfo("SUPABASE_SERVICE_ROLE_KEY"),
        },
        genai,
      },
      null,
      2
    )
  );
}
