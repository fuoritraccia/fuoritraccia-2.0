// Versione Vercel di netlify/functions/album-lookup.js. Stessa logica,
// involucro diverso (export default handler(req, res)). Se tocchi la logica,
// replicala nell'altra copia.
//
// Riconoscimento d'intento PRIMA della ricerca principale.
// Distingue "l'utente ha nominato un album specifico" da "l'utente descrive un
// mood", e — nel primo caso — VERIFICA che l'album esista davvero su Discogs
// (da cui prende i metadati canonici). Se non è verificabile, si comporta come
// nel caso mood: non si inventa nulla.

let GoogleGenAI;
async function loadGenAI() {
  if (GoogleGenAI) return GoogleGenAI;
  try {
    ({ GoogleGenAI } = await import("@google/genai"));
  } catch {
    /* il chiamante degrada su mood */
  }
  return GoogleGenAI;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(res, statusCode, body) {
  const headers = { ...CORS, "Content-Type": "application/json" };
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  return res.status(statusCode).send(JSON.stringify(body));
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

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"];

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*[([][^)\]]*[)\]]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+/, "")
    .trim();
}

function tokenOverlap(a, b) {
  const A = new Set(norm(a).split(" ").filter(Boolean));
  const B = new Set(norm(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / Math.min(A.size, B.size);
}

async function classify(ai, query) {
  const prompt = `L'utente di un sito di scoperta musicale ha scritto questa richiesta: «${query}».
Stabilisci se sta nominando un ALBUM musicale specifico (magari con l'artista), oppure se sta descrivendo un'atmosfera / un mood / un contesto d'ascolto.
Rispondi ESCLUSIVAMENTE con un JSON valido:
{"is_album": true|false, "is_artist": true|false, "artist": "nome artista o null", "title": "titolo album o null", "description": "una frase evocativa e concreta sull'album (max ~20 parole), oppure null"}
Regole:
- is_album=true solo se è chiaramente un disco identificabile.
- is_artist=true quando l'utente chiede la produzione di un ARTISTA senza nominare un disco preciso: "album di X", "dischi di X", "discografia di X", "cosa ha fatto X", "il meglio di X", oppure anche solo il nome di un artista da solo. In quel caso artist=nome dell'artista, title=null.
- Se nomina artista E disco insieme, vince is_album. Se non nomina nessuno dei due, sono entrambi false.
- Titolo e artista possono comparire in QUALSIASI ordine, con o senza connettivi ("di", "by", "-", "–") o senza alcun connettivo: valuta entrambe le interpretazioni prima di concludere che non è un album. Esempi tutti equivalenti: "Armani Doc IDDU", "IDDU Armani Doc", "IDDU di Armani Doc", "IDDU - Armani Doc" => is_album=true, artist="Armani Doc", title="IDDU".
- Frasi come "qualcosa di rilassante", "musica per studiare", "un pomeriggio di pioggia" => is_album=false.
- Richieste di somiglianza ("qualcosa di simile a X", "come X", "sullo stile di X", "tipo X") => is_album=false: l'utente vuole dischi affini, non quel disco.
- Non inventare album.`;

  let lastErr;
  for (const model of MODELS) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { temperature: 0, responseMimeType: "application/json" },
      });
      const raw = (res.text || "").replace(/```json/gi, "").replace(/```/g, "").trim();
      return JSON.parse(raw);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("classificazione non riuscita");
}

async function verifyOnDiscogs(artist, title, token) {
  if (!token) return null;
  const q = encodeURIComponent(`${artist || ""} ${title || ""}`.trim());
  const url = `https://api.discogs.com/database/search?q=${q}&type=master&per_page=5&token=${token}`;
  let data;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "FuoriTracciaApp/1.0 (+https://fuoritraccia.com)", Accept: "application/json" } });
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  }
  const results = Array.isArray(data && data.results) ? data.results : [];

  for (const r of results) {
    const full = String(r.title || "");
    const dash = full.indexOf(" - ");
    const dArtist = dash > -1 ? full.slice(0, dash) : "";
    const dTitle = dash > -1 ? full.slice(dash + 3) : full;

    const titleOk = norm(dTitle) === norm(title) || tokenOverlap(dTitle, title) >= 0.8;
    const artistOk = !artist || norm(dArtist) === norm(artist) || tokenOverlap(dArtist, artist) >= 0.7;
    if (titleOk && artistOk) {
      // etichetta genere per la card: se un solo genere Discogs è già pulito,
      // altrimenti lo style è più specifico (evita "Electronic" per OK Computer).
      let genre = "";
      if (Array.isArray(r.genre) && r.genre.length === 1) genre = r.genre[0];
      else if (Array.isArray(r.style) && r.style.length) genre = r.style[0];
      else if (Array.isArray(r.genre) && r.genre.length) genre = r.genre[0];
      return {
        artist: (dArtist || artist || "").replace(/\s*\(\d+\)\s*$/, "").trim(),
        title: (dTitle || title || "").trim(),
        year: r.year ? String(r.year) : "",
        genre,
      };
    }
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    return res.status(200).send("");
  }
  if (req.method !== "POST") return json(res, 405, { error: "Metodo non consentito" });

  let body;
  try {
    body = readBody(req);
  } catch {
    return json(res, 400, { error: "Body non valido" });
  }
  const query = String(body.query || "").trim();
  if (!query || query.length > 400) return json(res, 400, { error: "Query mancante" });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(res, 200, { mode: "mood", album: null }); // degrada senza rompere

  const GenAI = await loadGenAI();
  if (!GenAI) return json(res, 200, { mode: "mood", album: null });

  try {
    const ai = new GenAI({ apiKey });
    const c = await classify(ai, query);

    if (!c) return json(res, 200, { mode: "mood", album: null });

    // Richiesta per ARTISTA: "album di Calcutta", "dischi di De André", o anche
    // solo "Calcutta". Prima non esisteva e finiva tra i mood, quindi veniva
    // trattata come uno stato d'animo e usciva qualunque cosa. Qui non si
    // verifica niente su Discogs: non c'e' un disco da verificare, c'e' un nome
    // da passare alla ricerca vera, che poi verifica album per album.
    if (!c.is_album && c.is_artist && c.artist) {
      return json(res, 200, { mode: "artist", artist: String(c.artist).trim(), album: null });
    }

    if (!c.is_album || !c.title) {
      return json(res, 200, { mode: "mood", album: null });
    }

    const verified = await verifyOnDiscogs(c.artist, c.title, process.env.DISCOGS_TOKEN);
    if (!verified) {
      // nominato ma non verificabile: comportati come mood, non inventare
      return json(res, 200, { mode: "mood", album: null });
    }

    return json(res, 200, {
      mode: "exact",
      album: {
        artist: verified.artist,
        title: verified.title,
        year: verified.year,
        genre: verified.genre,
        description: typeof c.description === "string" ? c.description.trim() : "",
      },
    });
  } catch (e) {
    return json(res, 200, { mode: "mood", album: null }); // qualsiasi errore => mood, nessun blocco
  }
}
