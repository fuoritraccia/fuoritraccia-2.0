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
// Una singola interrogazione a Discogs. Tre esiti distinti, e la distinzione
// conta: "assente" si puo' ritentare, "errore" no — un rate limit non deve
// far sparire un disco che esiste.
/** Tetto per SINGOLA interrogazione a Discogs. Senza, una Discogs lenta
 *  appendeva la funzione finche' Vercel non la uccideva (misurato: con 2,5s
 *  per chiamata la sola verifica arrivava a 10,0s, cioe' esattamente il
 *  limite di esecuzione) e l'utente leggeva "Qualcosa e' andato storto". */
const DISCOGS_TIMEOUT_MS = 2500;

/** Budget COMPLESSIVO della verifica, per tutti gli album insieme. Oltre
 *  questo si smette di interrogare e gli album rimasti passano NON verificati.
 *  E' un indebolimento consapevole della garanzia "mai un album non
 *  verificato", e vale la pena dire perche': l'alternativa non era "verificare
 *  meglio", era la funzione uccisa a meta', che non verifica niente E mostra
 *  un errore. Meglio tre dischi di cui qualcuno non ricontrollato che nessun
 *  disco. Il grosso del tempo qui e' della chiamata al modello, che viene
 *  prima: a questa restano pochi secondi. */
const DISCOGS_BUDGET_MS = 3500;

/** Quanti album servono a valle. `/scopri` ne chiede cinque e ne mostra tre:
 *  gli ultimi due sono riserve. Serve qui perche' un album NON verificato non
 *  e' piu' equivalente a uno verificato: entra solo se senza di lui non si
 *  arriva a tre. */
const MINIMO_ALBUM = 3;

async function cercaSuDiscogs(q, token, tipo, msResidui) {
  // Il tetto della singola chiamata e' il PIU' PICCOLO fra il suo e quanto
  // resta del budget complessivo. Senza questo legame il totale poteva
  // arrivare a budget + timeout (misurato: 5008ms con un budget di 3500),
  // perche' una chiamata avviata un istante prima della scadenza si
  // prendeva comunque i suoi 2,5s pieni.
  const ms = Math.max(200, Math.min(DISCOGS_TIMEOUT_MS, msResidui ?? DISCOGS_TIMEOUT_MS));
  const ctrl = new AbortController();
  const killer = setTimeout(() => ctrl.abort(), ms);
  try {
    const url = `https://api.discogs.com/database/search?q=${encodeURIComponent(q)}&type=${tipo}&token=${token}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "FuoriTracciaApp/1.0" },
      signal: ctrl.signal,
    });
    if (!res.ok) return "errore"; // rate limit o guasto: non bloccare
    const data = await res.json();
    return data.results && data.results.length > 0 ? "trovato" : "assente";
  } catch (err) {
    // Un abort per timeout e' un "non lo so", non un "non esiste": stessa
    // sorte del rate limit, il disco si tiene.
    console.warn("Verifica Discogs non conclusa:", err?.name || err?.message || err);
    return "errore";
  } finally {
    clearTimeout(killer);
  }
}

/**
 * Tre esiti, non due, e la differenza e' tutta qui:
 *   "si"  = Discogs lo conferma
 *   "no"  = Discogs risponde e non lo trova: album inventato, si butta
 *   "boh" = non si e' potuto accertare (rate limit, timeout, budget finito)
 * Prima "boh" e "si" erano lo stesso `true`, quindi un disco mai controllato
 * arrivava a schermo indistinguibile da uno verificato. Ora chi chiama puo'
 * preferire i verificati e usare gli incerti solo per non restare a mani
 * vuote: vedi MINIMO_ALBUM.
 */
async function verifyWithDiscogs(artist, title, token, scadenza) {
  if (!token) return "si"; // Se il token non è impostato, salta la verifica senza bloccare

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
      // Fuori budget: si smette di chiedere e il disco si tiene. Vedi
      // DISCOGS_BUDGET_MS per il perche' del fail-open.
      const residui = scadenza ? scadenza - Date.now() : undefined;
      if (residui !== undefined && residui <= 0) return "boh";
      const esito = await cercaSuDiscogs(`${artist} ${t}`, token, tipo, residui);
      // "errore" = rate limit, timeout o guasto: non e' una prova di
      // inesistenza, quindi il disco non si butta. Ma non e' nemmeno una
      // conferma, e adesso questa differenza la sappiamo dire.
      if (esito === "errore") return "boh";
      if (esito === "trovato") return "si";
    }
  }
  return "no";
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

/** Stati che dicono "riprova", non "questo modello non esiste". Un sovraccarico
 *  riguarda la CAPACITA' dei server, quindi cambiare modello non aiuta: aiuta
 *  aspettare un attimo e richiedere. */
const STATI_SOVRACCARICO = new Set([429, 500, 502, 503, 504]);

/** Tetto complessivo dei tentativi. Deve restare sotto il limite di esecuzione
 *  della piattaforma (10s sul piano gratuito di Vercel), o la funzione viene
 *  UCCISA prima di poter rispondere: il client riceve una pagina d'errore HTML
 *  invece di un JSON, `res.json()` fallisce, e a schermo esce un errore
 *  generico. E' esattamente cosi' che un guasto temporaneo di Google e'
 *  sembrato per due giorni una regressione del sito. */
const BUDGET_TENTATIVI_MS = 8000;
const ATTESA_RITENTATIVO_MS = 800;

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Lo stato HTTP di un errore di @google/genai.
 *
 * `err.status` spesso NON c'e', e non e' un dettaglio: nei log di produzione
 * si leggeva `Modello "gemini-3.5-flash" non disponibile (?)` mentre il
 * messaggio conteneva "got status: 503 Service Unavailable". Leggendo solo
 * `err.status` il codice non riusciva a distinguere un sovraccarico da un
 * modello ritirato, e li trattava tutti allo stesso modo. Per questo qui si
 * guarda anche dentro il testo.
 */
function statoDi(err) {
  if (typeof err?.status === "number") return err.status;
  const t = String(err?.message || "");
  const m =
    t.match(/status:\s*(\d{3})/i) ||
    t.match(/"code"\s*:\s*(\d{3})/) ||
    t.match(/\b(429|5\d\d)\b/);
  return m ? Number(m[1]) : 0;
}

async function generateWithFallback(ai, { modelName, systemInstructionText, userPrompt, config }) {
  const chain = [modelName, ...MODEL_FALLBACK_CHAIN].filter(
    (m, i, arr) => m && arr.indexOf(m) === i
  );

  const scadenza = Date.now() + BUDGET_TENTATIVI_MS;
  let lastError = null;
  let sovraccarico = false;

  async function prova(candidate) {
    const response = await ai.models.generateContent({
      model: candidate,
      contents: userPrompt || "Ciao",
      config: {
        systemInstruction: systemInstructionText,
        ...config,
      },
    });
    return { text: response.text, modelUsed: candidate };
  }

  for (const candidate of chain) {
    if (Date.now() >= scadenza) break;
    try {
      return await prova(candidate);
    } catch (err) {
      const stato = statoDi(err);
      lastError = err;
      console.warn(`Modello "${candidate}" non disponibile (${stato || "?"}):`, err.message);

      if (STATI_SOVRACCARICO.has(stato)) {
        sovraccarico = true;
        // Un solo ritentativo sullo STESSO modello: su un picco di richieste
        // e' la mossa che ha davvero una probabilita' di riuscire.
        if (Date.now() + ATTESA_RITENTATIVO_MS < scadenza) {
          await dormi(ATTESA_RITENTATIVO_MS);
          try {
            return await prova(candidate);
          } catch (err2) {
            lastError = err2;
            console.warn(`Modello "${candidate}" ancora sovraccarico (${statoDi(err2) || "?"})`);
          }
        }
      }
    }
  }

  const finale = lastError || new Error("Nessun modello Gemini disponibile");
  // Lo legge l'handler per rispondere 503 + motivo invece di un 500 muto.
  finale.ftSovraccarico = sovraccarico;
  throw finale;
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
          // Un solo orologio per TUTTI gli album: il budget e' complessivo,
          // non per disco, o cinque verifiche lente si sommerebbero lo stesso.
          const scadenza = Date.now() + DISCOGS_BUDGET_MS;
          const esiti = await Promise.all(
            parsedData.albums.map((album) =>
              verifyWithDiscogs(album.artist, album.title, discogsToken, scadenza)
            )
          );
          // Gli album che Discogs NON conferma non sono tutti uguali: "no" e'
          // un album inventato e se ne va sempre, "boh" e' uno che non si e'
          // riusciti a controllare. Gli incerti entrano solo per arrivare a
          // MINIMO_ALBUM, e in coda di quelli sicuri: cosi' nel caso normale
          // (Discogs risponde) non ne passa nemmeno uno, e nel caso brutto si
          // mostrano tre dischi invece di una schermata vuota.
          // Il filtro conserva l'ORDINE del modello: il suo e' un ordine di
          // preferenza, e il client mostra i primi tre tenendo gli altri come
          // riserve.
          let quotaIncerti = Math.max(0, MINIMO_ALBUM - esiti.filter((e) => e === "si").length);
          parsedData.albums = parsedData.albums.filter((_, i) => {
            if (esiti[i] === "si") return true;
            if (esiti[i] === "no") return false;
            if (quotaIncerti > 0) {
              quotaIncerti--;
              return true;
            }
            return false;
          });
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
    // Un sovraccarico non e' un guasto nostro: si risponde 503 con un motivo
    // riconoscibile, cosi' il client puo' dire "riprova fra un minuto" invece
    // di un errore generico che sembra una regressione del sito.
    const sovraccarico = error?.ftSovraccarico === true;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");
    return res.status(sovraccarico ? 503 : 500).send(
      JSON.stringify({
        error: {
          message: sovraccarico
            ? "Il servizio di generazione e' momentaneamente sovraccarico."
            : error.message || "Errore durante l'esecuzione",
          motivo: sovraccarico ? "sovraccarico" : undefined,
          stack: error.stack
        }
      })
    );
  }
}
