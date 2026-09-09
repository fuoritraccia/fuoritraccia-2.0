// Versione Vercel di netlify/functions/discogs.js. Stessa logica, involucro
// diverso (export default handler(req, res)). Se tocchi la logica, replicala
// nell'altra copia.
//
// Proxy server-side per l'API Discogs. Tiene il DISCOGS_TOKEN fuori dal client
// e gestisce i rate limit (429) con retry/backoff.

const BASE = "https://api.discogs.com";
const UA = "FuoriTracciaApp/1.0 +https://fuoritraccia.com";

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function discogsFetch(path, token, tries = 0) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${BASE}${path}${sep}token=${token}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });

  if (res.status === 429 && tries < 3) {
    const retryAfter = parseInt(res.headers.get("Retry-After") || "0", 10);
    const wait = retryAfter > 0 ? retryAfter * 1000 : Math.pow(2, tries) * 1000;
    await sleep(wait);
    return discogsFetch(path, token, tries + 1);
  }
  if (!res.ok) {
    const err = new Error(`Discogs ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function cleanName(s) {
  return String(s || "").replace(/\s*\(\d+\)\s*$/, "").trim();
}

function normalizeSearchHit(hit) {
  return {
    id: hit.id,
    title: hit.title || "", // "Artista - Titolo"
    year: hit.year || "",
    country: hit.country || "",
    label: Array.isArray(hit.label) ? hit.label[0] : hit.label || "",
    catno: hit.catno || "",
    format: Array.isArray(hit.format) ? hit.format.join(", ") : hit.format || "",
    thumb: hit.cover_image || hit.thumb || "",
  };
}

// Hit di ricerca a livello "master" (l'album, non l'edizione fisica): titolo
// "Artista - Titolo", genere pulito, per aggiungere ai Preferiti dalla Libreria.
function normalizeMasterHit(hit) {
  const full = String(hit.title || "");
  const dash = full.indexOf(" - ");
  const artist = dash > -1 ? full.slice(0, dash).trim() : "";
  const title = dash > -1 ? full.slice(dash + 3).trim() : full.trim();
  let genre = "";
  if (Array.isArray(hit.genre) && hit.genre.length) genre = hit.genre[0];
  else if (Array.isArray(hit.style) && hit.style.length) genre = hit.style[0];
  return {
    id: hit.id,
    artist: artist.replace(/\s*\(\d+\)\s*$/, ""),
    title,
    year: hit.year ? String(hit.year) : "",
    genre,
    thumb: hit.cover_image || hit.thumb || "",
  };
}

function normalizeCollectionItem(r) {
  const bi = r.basic_information || {};
  const fmt = (bi.formats || [])[0] || {};
  const lbl = (bi.labels || [])[0] || {};
  const notes = Array.isArray(r.notes) ? r.notes : [];
  const noteVal = (id) => notes.find((n) => n.field_id === id)?.value || "";
  // Discogs espone `genres` (macro: Rock, Jazz…) e `styles` (Post-Punk, Hard Bop…):
  // teniamo il primo genere, e ripieghiamo sullo stile quando il genere manca.
  const genre = (bi.genres || [])[0] || (bi.styles || [])[0] || "";
  return {
    discogs_release_id: bi.id || null,
    title: bi.title || "",
    artist: (bi.artists || []).map((a) => cleanName(a.name)).filter(Boolean).join(", "),
    year: bi.year || "",
    formatRaw: [fmt.name, ...(fmt.descriptions || []), fmt.text].filter(Boolean).join(" "),
    genre,
    label: cleanName(lbl.name),
    catno: lbl.catno || "",
    country: "",
    cover: bi.cover_image || bi.thumb || "",
    discogsUrl: bi.id ? `https://www.discogs.com/release/${bi.id}` : "",
    // campi standard della collezione Discogs: 1 = Media Condition, 2 = Sleeve Condition, 3 = Notes
    mediaCondition: noteVal(1),
    sleeveCondition: noteVal(2),
    userNotes: noteVal(3),
  };
}

function normalizeRelease(rel, originalYear) {
  const fmt = (rel.formats || [])[0] || {};
  const descriptions = (fmt.descriptions || []).filter(Boolean);
  const editionDesc = [
    ...descriptions.filter((d) => !/^(lp|album)$/i.test(d)),
    fmt.text,
  ]
    .filter(Boolean)
    .join(", ");

  const lbl = (rel.labels || [])[0] || {};
  const genre = (rel.genres || [])[0] || (rel.styles || [])[0] || "";

  return {
    id: rel.id,
    title: rel.title || "",
    artist: (rel.artists || []).map((a) => cleanName(a.name)).filter(Boolean).join(", "),
    editionYear: rel.year || "",
    originalYear: originalYear || rel.year || "",
    country: rel.country || "",
    label: cleanName(lbl.name),
    catno: lbl.catno || "",
    formatRaw: [fmt.name, ...descriptions, fmt.text].filter(Boolean).join(" "),
    genre,
    editionDesc,
    cover: (rel.images || [])[0]?.uri || (rel.images || [])[0]?.resource_url || "",
    discogsUrl: `https://www.discogs.com/release/${rel.id}`,
  };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    return res.status(200).send("");
  }

  const token = process.env.DISCOGS_TOKEN;
  if (!token) return json(res, 500, { error: "DISCOGS_TOKEN non configurato" });

  let body;
  try {
    body = readBody(req);
  } catch {
    return json(res, 400, { error: "Body non valido" });
  }

  try {
    if (body.action === "search") {
      const q = String(body.q || "").trim();
      if (q.length < 2) return json(res, 400, { error: "Query troppo corta" });
      const data = await discogsFetch(
        `/database/search?type=release&per_page=12&q=${encodeURIComponent(q)}`,
        token
      );
      return json(res, 200, { results: (data.results || []).map(normalizeSearchHit) });
    }

    if (body.action === "master-search") {
      const q = String(body.q || "").trim();
      if (q.length < 2) return json(res, 400, { error: "Query troppo corta" });
      const data = await discogsFetch(
        `/database/search?type=master&per_page=8&q=${encodeURIComponent(q)}`,
        token
      );
      const results = (data.results || [])
        .map(normalizeMasterHit)
        .filter((r) => r.title);
      return json(res, 200, { results });
    }

    if (body.action === "release") {
      const id = String(body.id || "").replace(/\D/g, "");
      if (!id) return json(res, 400, { error: "id mancante" });
      const rel = await discogsFetch(`/releases/${id}`, token);
      let originalYear = rel.year || null;
      if (rel.master_id) {
        try {
          const master = await discogsFetch(`/masters/${rel.master_id}`, token);
          if (master.year) originalYear = master.year;
        } catch {
          /* master non disponibile: teniamo l'anno dell'edizione */
        }
      }
      return json(res, 200, { release: normalizeRelease(rel, originalYear) });
    }

    if (body.action === "collection") {
      const username = String(body.username || "").trim().replace(/[^A-Za-z0-9._-]/g, "");
      if (!username) return json(res, 400, { error: "Username Discogs mancante." });
      const page = Math.max(1, parseInt(body.page, 10) || 1);
      const data = await discogsFetch(
        `/users/${encodeURIComponent(username)}/collection/folders/0/releases?per_page=100&page=${page}&sort=added&sort_order=desc`,
        token
      );
      return json(res, 200, {
        pagination: data.pagination || { page, pages: 1, items: 0 },
        items: (data.releases || []).map(normalizeCollectionItem),
      });
    }

    return json(res, 400, { error: "Azione non valida" });
  } catch (err) {
    if (err.status === 429) return json(res, 429, { error: "Discogs è occupato in questo momento. Riprova tra qualche secondo." });
    if (err.status === 404) return json(res, 404, { error: "Utente Discogs non trovato." });
    if (err.status === 401 || err.status === 403)
      return json(res, 403, { error: "Questa collezione non è pubblica. Rendila pubblica su Discogs e riprova." });
    return json(res, 502, { error: "Non riesco a contattare Discogs adesso." });
  }
}
