// Meteo → un "taglio" musicale. Usa Open-Meteo (nessuna chiave). La posizione
// arriva già arrotondata dal client (posizione approssimativa). Se Open-Meteo
// non risponde, il client ignora e resta sul solo criterio data/ora.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(statusCode, body) {
  return { statusCode, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify(body) };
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

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: CORS, body: "" };
  if (event.httpMethod !== "POST") return json(405, { error: "Metodo non consentito" });

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Body non valido" });
  }

  const lat = Number(body.lat);
  const lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(400, { error: "Coordinate non valide" });
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}` +
    `&current=temperature_2m,weather_code,is_day&timezone=auto`;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    clearTimeout(t);
    if (!res.ok) return json(502, { error: "Meteo non disponibile" });

    const data = await res.json();
    const cur = data && data.current;
    if (!cur || typeof cur.weather_code !== "number") return json(502, { error: "Meteo non disponibile" });

    const temp = typeof cur.temperature_2m === "number" ? Math.round(cur.temperature_2m) : null;
    const isDay = cur.is_day === 1 || cur.is_day === true;
    const { tag, condition } = classify(cur.weather_code, temp, isDay);

    return {
      statusCode: 200,
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=1800" },
      body: JSON.stringify({ tag, condition, temp, isDay }),
    };
  } catch {
    return json(502, { error: "Meteo non disponibile" });
  }
};
