let GoogleGenAI;
try {
  const genaiModule = require("@google/genai");
  GoogleGenAI = genaiModule.GoogleGenAI;
} catch (e) {
  console.warn("Utilizzo importazione dinamica per @google/genai");
}

// Funzione di verifica reale dell'album tramite Discogs Search API
// Una singola interrogazione a Discogs. Tre esiti distinti, e la distinzione
// conta: "assente" si puo' ritentare, "errore" no — un rate limit non deve
// far sparire un disco che esiste.
async function cercaSuDiscogs(q, token, tipo) {
  try {
    const url = `https://api.discogs.com/database/search?q=${encodeURIComponent(q)}&type=${tipo}&token=${token}`;
    const res = await fetch(url, { headers: { "User-Agent": "FuoriTracciaApp/1.0" } });
    if (!res.ok) return "errore"; // rate limit o guasto: non bloccare
    const data = await res.json();
    return data.results && data.results.length > 0 ? "trovato" : "assente";
  } catch (err) {
    console.error("Errore verifica Discogs:", err);
    return "errore";
  }
}

async function verifyWithDiscogs(artist, title, token) {
  if (!token) return true; // Se il token non è impostato, salta la verifica senza bloccare

  // Si prova per gradi. Prima i master (una voce per album, la piu' pulita),
  // poi le release: molti dischi — l'indie italiano in particolare — su
  // Discogs esistono SOLO come release. "Gazzelle - Superbattito" da' 0
  // risultati fra i master e 2 fra le release: cercando solo i master lo
  // buttavamo via, ed e' un disco vero.
  // E per ogni tipo si prova anche il titolo senza le code fra parentesi: il
  // modello sbaglia spesso li' — proponeva "Banzai (Lato A)" mentre il disco
  // vero e' "(Lato Blu)", e su Discogs l'album esiste come "Banzai" e basta.
  const titolo = String(title || "").trim();
  const pulito = titolo.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").trim();
  const varianti = pulito && pulito !== titolo ? [titolo, pulito] : [titolo];

  for (const tipo of ["master", "release"]) {
    for (const t of varianti) {
      const esito = await cercaSuDiscogs(`${artist} ${t}`, token, tipo);
      // "errore" = rate limit o guasto: non e' una prova di inesistenza,
      // quindi si tiene il disco invece di farlo sparire.
      if (esito === "errore" || esito === "trovato") return true;
    }
  }
  return false;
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

exports.handler = async function (event, context) {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
      body: "",
    };
  }

  try {
    if (!GoogleGenAI) {
      const mod = await import("@google/genai");
      GoogleGenAI = mod.GoogleGenAI;
    }

    const body = JSON.parse(event.body || "{}");
    const apiKey = process.env.GEMINI_API_KEY;
    const discogsToken = process.env.DISCOGS_TOKEN;

    if (!apiKey) {
      return {
        statusCode: 500,
        headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
        body: JSON.stringify({ error: { message: "GEMINI_API_KEY mancante nelle variabili d'ambiente" } })
      };
    }

    // Utilizza gemini-3.6-flash come impostazione predefinita (raccomandato da Google)
    const modelName = body.model || process.env.GEMINI_MODEL || "gemini-3.6-flash";
    const ai = new GoogleGenAI({ apiKey });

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
    // Il DEFAULT resta 0.0 di proposito. Non e' pigrizia: `AlbumInfoPanel` e
    // `AlbumChatThread` chiamano questa stessa function SENZA passare una
    // temperature, quindi vivono sul default — e li' serve determinismo, sono
    // compiti fattuali su un album reale. Alzare il default li cambierebbe
    // senza che nessuno l'abbia chiesto.
    // Il TETTO invece sale da 0.5 a 1.0: serve a /scopri, che la passa
    // esplicita. Con 0.0 e una sola domanda "dammi 3 album" il modello
    // convergeva sempre sugli stessi dischi ovvi per una data richiesta.
    const requestedTemp = body.payload?.generationConfig?.temperature;
    const config = {
      temperature:
        typeof requestedTemp === "number"
          ? Math.min(Math.max(requestedTemp, 0), 1)
          : 0.0,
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

    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        candidates: [{ content: { parts: [{ text: responseText }] } }],
        _modelUsed: modelUsed,
      }),
    };

  } catch (error) {
    return {
      statusCode: 500,
      headers: { 
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ 
        error: { 
          message: error.message || "Errore durante l'esecuzione",
          stack: error.stack 
        } 
      }),
    };
  }
};
