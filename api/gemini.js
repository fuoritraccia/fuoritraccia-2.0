// Versione Vercel di netlify/functions/gemini.js.
//
// Stessa logica, involucro diverso: Vercel usa `export default handler(req, res)`
// mentre Netlify usa `exports.handler(event, context)`. Le due copie sono
// volutamente duplicate — come già succede tra le funzioni Netlify (vedi
// CLAUDE.md, "Convenzioni") — perché netlify/functions/*.js è CommonJS dentro
// un package "type": "module": non è importabile da un file ESM in api/.
//
// Se tocchi la logica qui, replicala in netlify/functions/gemini.js e viceversa.

let GoogleGenAI;
async function loadGenAI() {
  if (GoogleGenAI) return GoogleGenAI;
  const mod = await import("@google/genai");
  GoogleGenAI = mod.GoogleGenAI;
  return GoogleGenAI;
}

// Funzione di verifica reale dell'album tramite Discogs Search API
async function verifyWithDiscogs(artist, title, token) {
  if (!token) return true; // Se il token non è impostato, salta la verifica senza bloccare
  try {
    const query = encodeURIComponent(`${artist} ${title}`);
    const url = `https://api.discogs.com/database/search?q=${query}&type=master&token=${token}`;

    const res = await fetch(url, {
      headers: { "User-Agent": "FuoriTracciaApp/1.0" }
    });

    if (!res.ok) return true; // In caso di errore o rate limit API, mantieni il disco

    const data = await res.json();
    return data.results && data.results.length > 0;
  } catch (err) {
    console.error("Errore verifica Discogs:", err);
    return true;
  }
}

// Catena dei modelli di fallback, aggiornata ad agosto 2026: rimossi i modelli
// della serie 2.x (2.0-flash, 2.5-flash), ritirati da Google. gemini-3.6-flash
// è il modello "workhorse" attualmente raccomandato da Google stessa nei
// messaggi di errore dei modelli deprecati.
const MODEL_FALLBACK_CHAIN = [
  process.env.GEMINI_MODEL,
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
].filter(Boolean);

async function generateWithFallback(ai, { modelName, systemInstructionText, userPrompt, config }) {
  const chain = [modelName, ...MODEL_FALLBACK_CHAIN].filter(
    (m, i, arr) => m && arr.indexOf(m) === i
  );

  let lastError = null;
  for (const candidate of chain) {
    try {
      const response = await ai.models.generateContent({
        model: candidate,
        contents: userPrompt || "Ciao",
        config: {
          systemInstruction: systemInstructionText,
          ...config,
        },
      });

      return { text: response.text, modelUsed: candidate };
    } catch (err) {
      console.warn(`Modello "${candidate}" non disponibile (${err.status || "?"}), provo il successivo...`, err.message);
      lastError = err;
    }
  }
  throw lastError || new Error("Nessun modello Gemini disponibile");
}

// Vercel pre-parsa il body JSON in req.body; restano i casi stringa/Buffer
// (Content-Type assente o diverso) per allinearsi al JSON.parse di Netlify.
function readBody(req) {
  const b = req.body;
  if (b === undefined || b === null || b === "") return {};
  if (typeof b === "string") return JSON.parse(b);
  if (Buffer.isBuffer(b)) return JSON.parse(b.toString("utf8"));
  return b;
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    return res.status(200).send("");
  }

  try {
    const GenAI = await loadGenAI();

    const body = readBody(req);
    const apiKey = process.env.GEMINI_API_KEY;
    const discogsToken = process.env.DISCOGS_TOKEN;

    if (!apiKey) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Content-Type", "application/json");
      return res
        .status(500)
        .send(JSON.stringify({ error: { message: "GEMINI_API_KEY mancante nelle variabili d'ambiente" } }));
    }

    // Utilizza gemini-3.6-flash come impostazione predefinita (raccomandato da Google)
    const modelName = body.model || process.env.GEMINI_MODEL || "gemini-3.6-flash";
    const ai = new GenAI({ apiKey });

    let systemInstructionText = `Sei l'assistente musicale ufficiale di FUORITRACCIA.
ZERO CREATIVITÀ SUI DATI SOGGETTIVI/STORICI:
1. Consiglia SOLO ed ESCLUSIVAMENTE album reali con la loro discografia ufficiale corretta.
2. NON scambiare MAI nomi di band con titoli di album o viceversa.
3. Se hai il minimo dubbio sull'esistenza di un album o sull'associazione artista-album, scartalo.`;

    if (body.payload?.systemInstruction?.parts) {
      systemInstructionText += "\n\n" + body.payload.systemInstruction.parts[0].text;
    }

    let userPrompt = "";
    if (body.payload?.contents?.[0]?.parts) {
      userPrompt = body.payload.contents[0].parts[0].text;
    } else if (body.prompt) {
      userPrompt = body.prompt;
    }

    // NOTA (ago 2026): Google ha segnato "temperature" come parametro deprecato
    // nelle release notes più recenti (ancora funzionante per compatibilità,
    // ma non più il meccanismo raccomandato). Se in futuro smette di essere
    // accettato, questo è il punto da rivedere.
    const requestedTemp = body.payload?.generationConfig?.temperature;
    const config = {
      temperature: typeof requestedTemp === "number" ? Math.min(requestedTemp, 0.5) : 0.0,
    };
    if (body.payload?.generationConfig?.responseMimeType) {
      config.responseMimeType = body.payload.generationConfig.responseMimeType;
    }

    const out = await generateWithFallback(ai, { modelName, systemInstructionText, userPrompt, config });
    let responseText = out.text;
    const modelUsed = out.modelUsed;

    // Filtro di verifica con Discogs se la risposta è JSON e contiene "albums".
    // Il client può disattivarlo con verifyAlbums:false (es. selezione dai preferiti,
    // già album reali) per risparmiare la latenza della verifica.
    if (config.responseMimeType === "application/json" && discogsToken && body.verifyAlbums !== false) {
      try {
        let cleanJson = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsedData = JSON.parse(cleanJson);

        if (parsedData.albums && Array.isArray(parsedData.albums)) {
          // Verifica i 3 album in parallelo (prima erano in serie -> ~1s di latenza in meno)
          const checks = await Promise.all(
            parsedData.albums.map((album) =>
              verifyWithDiscogs(album.artist, album.title, discogsToken)
            )
          );
          parsedData.albums = parsedData.albums.filter((_, i) => checks[i]);
          responseText = JSON.stringify(parsedData);
        }
      } catch (e) {
        console.warn("Parsing JSON per Discogs fallito:", e);
      }
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");
    return res.status(200).send(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: responseText }] } }],
        _modelUsed: modelUsed,
      })
    );

  } catch (error) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");
    return res.status(500).send(
      JSON.stringify({
        error: {
          message: error.message || "Errore durante l'esecuzione",
          stack: error.stack
        }
      })
    );
  }
}
