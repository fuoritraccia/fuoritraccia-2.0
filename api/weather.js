// Versione Vercel di netlify/functions/weather.js. Stessa logica, involucro
// diverso (export default handler(req, res)). Se tocchi la logica, replicala
// nell'altra copia.
//
// Meteo → un "taglio" musicale. Usa Open-Meteo (nessuna chiave). La posizione
// arriva già arrotondata dal client (posizione approssimativa). Se Open-Meteo
// non risponde, il client ignora e resta sul solo criterio data/ora.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(res, statusCode, body, extraHeaders = {}) {
  const headers = { ...CORS, "Content-Type": "application/json", ...extraHeaders };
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

// codici WMO: https://open-meteo.com/en/docs
const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const RAIN = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const FOG = new Set([45, 48]);

function classify(code, temp, isDay) {
  if (SNOW.has(code)) return { tag: "neve", condition: "neve" };
  if (RAIN.has(code)) return { tag: "pioggia", condition: "pioggia" };
  if (FOG.has(code) || code === 3) return { tag: "nuvoloso", condition: "nuvoloso" };

  // cielo sereno o poco nuvoloso (0, 1, 2)
  if (!isDay) return { tag: "notte-serena", condition: "notte serena" };
  if (typeof temp === "number") {
    if (temp >= 33) return { tag: "afoso", condition: "afa" };
    if (temp >= 28) return { tag: "sole-caldo", condition: "sole e caldo" };
    if (temp <= 3) return { tag: "freddo", condition: "freddo" };
  }
  return { tag: "sole", condition: "sole" };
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

  const lat = Number(body.lat);
  const lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(res, 400, { error: "Coordinate non valide" });
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}` +
    `&current=temperature_2m,weather_code,is_day&timezone=auto`;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    clearTimeout(t);
    if (!r.ok) return json(res, 502, { error: "Meteo non disponibile" });

    const data = await r.json();
    const cur = data && data.current;
    if (!cur || typeof cur.weather_code !== "number") return json(res, 502, { error: "Meteo non disponibile" });

    const temp = typeof cur.temperature_2m === "number" ? Math.round(cur.temperature_2m) : null;
    const isDay = cur.is_day === 1 || cur.is_day === true;
    const { tag, condition } = classify(cur.weather_code, temp, isDay);

    return json(
      res,
      200,
      { tag, condition, temp, isDay },
      { "Cache-Control": "public, max-age=1800" }
    );
  } catch {
    return json(res, 502, { error: "Meteo non disponibile" });
  }
}
