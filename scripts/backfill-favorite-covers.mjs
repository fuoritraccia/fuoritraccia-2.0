/**
 * Riempie `cover_url` nei preferiti che ce l'hanno vuoto.
 *
 *   node scripts/backfill-favorite-covers.mjs            (mostra e basta)
 *   node scripts/backfill-favorite-covers.mjs --scrivi   (scrive davvero)
 *
 * Perché serve. Un album generato da Gemini non porta con sé una copertina
 * (lo schema è artista/titolo/genere/anno/descrizione): la risolve
 * `AlbumCover` dopo, lato client. Fino al 2026-09-12 quell'URL non tornava
 * mai sull'oggetto album, quindi `addFavorite` salvava `cover_url: null` e la
 * Libreria rimetteva in coda una richiesta per ogni disco a ogni apertura.
 * Adesso i salvataggi nuovi la portano; questo script sistema quelli vecchi.
 *
 * Riusa la funzione `cover` vera, invocata in-process: stessa cache, stesse
 * fonti, stesso matching severo. Niente logica duplicata qui dentro.
 *
 * Scrive con la SERVICE ROLE key (bypassa la RLS): strumento da sviluppo.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIVI = process.argv.includes("--scrivi");

// .env -> process.env (nessuna dipendenza aggiunta, come gli altri script)
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const v = m[2].trim().replace(/^["']|["']$/g, "");
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const url = process.env.PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Mancano PUBLIC_SUPABASE_URL e/o SUPABASE_SERVICE_ROLE_KEY in .env.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const cover = (await import(new URL("../api/cover.js", import.meta.url).href)).default;

/** `res` finto: la funzione è scritta per Vercel, qui la invochiamo a mano. */
function finto() {
  const r = { headers: {}, code: 0, body: "" };
  r.setHeader = (k, v) => (r.headers[k] = v);
  r.status = (c) => ((r.code = c), r);
  r.send = (b) => ((r.body = b), r);
  return r;
}

async function risolvi(artist, title) {
  const res = finto();
  await cover({ method: "GET", query: { artist, title } }, res);
  try {
    return JSON.parse(res.body);
  } catch {
    return null;
  }
}

const { data, error } = await supabase
  .from("favorites")
  .select("user_id, album_key, artist, title")
  .is("cover_url", null)
  .order("saved_at", { ascending: false });

if (error) {
  console.error("Lettura fallita:", error.message);
  process.exit(1);
}
if (!data.length) {
  console.log("Nessun preferito senza copertina. Niente da fare.");
  process.exit(0);
}

console.log(
  `${data.length} preferiti senza cover_url.` +
    (SCRIVI ? " Risolvo e scrivo.\n" : " Prova a vuoto: aggiungi --scrivi per salvare.\n")
);

let trovate = 0;
let scritte = 0;
let mancanti = 0;

for (const riga of data) {
  const esito = await risolvi(riga.artist, riga.title);
  const coverUrl = esito && esito.cover_url;
  const etichetta = `${riga.artist} — ${riga.title}`;

  if (!coverUrl) {
    mancanti++;
    console.log(`  nessuna copertina   ${etichetta}`);
    continue;
  }

  trovate++;
  const fonte = `${esito.source}${esito.cached ? ", da cache" : ""}`;
  if (!SCRIVI) {
    console.log(`  trovata (${fonte})`.padEnd(34) + etichetta);
    continue;
  }

  const { error: wErr } = await supabase
    .from("favorites")
    .update({ cover_url: coverUrl })
    .eq("user_id", riga.user_id)
    .eq("album_key", riga.album_key);

  if (wErr) {
    console.log(`  SCRITTURA FALLITA   ${etichetta} — ${wErr.message}`);
  } else {
    scritte++;
    console.log(`  scritta (${fonte})`.padEnd(34) + etichetta);
  }
}

console.log(
  `\ntrovate ${trovate}, senza copertina ${mancanti}` + (SCRIVI ? `, scritte ${scritte}` : "")
);
