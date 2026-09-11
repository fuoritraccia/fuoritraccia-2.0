/**
 * Controllo della tabella `favorites` (migration 0006).
 *
 *   node scripts/check-favorites.mjs
 *
 * Serve per la verifica a mano dei Preferiti su account: dice se la migration
 * è stata eseguita, quante righe ci sono e mostra le ultime salvate. Legge le
 * chiavi da .env e usa la SERVICE ROLE key, quindi bypassa la RLS: è uno
 * strumento da sviluppo, non un pezzo del sito.
 *
 * Uso tipico: salvi un album dal browser mentre sei loggato, poi lanci questo
 * e controlli che la riga sia arrivata davvero nel database.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// .env -> process.env (nessuna dipendenza aggiunta, come compare-functions.mjs)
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
  console.error(
    "Mancano PUBLIC_SUPABASE_URL e/o SUPABASE_SERVICE_ROLE_KEY in .env."
  );
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

const { data, error, count } = await supabase
  .from("favorites")
  .select("album_key, artist, title, year, genre, user_id, saved_at", {
    count: "exact",
  })
  .order("saved_at", { ascending: false })
  .limit(10);

if (error) {
  if (/relation .*favorites.* does not exist|schema cache/i.test(error.message)) {
    console.error(
      "La tabella `favorites` non esiste ancora.\n" +
        "Esegui supabase/migrations/0006_favorites.sql nel SQL Editor di Supabase."
    );
    process.exit(2);
  }
  console.error("Errore:", error.message);
  process.exit(1);
}

console.log(`Tabella favorites: OK — ${count} riga/e in totale.\n`);
if (!data.length) {
  console.log("Nessun preferito salvato. Salvane uno dal sito e rilancia.");
} else {
  for (const r of data) {
    const meta = [r.year, r.genre].filter(Boolean).join(" · ");
    console.log(
      `  ${r.saved_at}  ${r.artist} — ${r.title}${meta ? `  (${meta})` : ""}`
    );
    console.log(`      key=${r.album_key}  user=${r.user_id}`);
  }
}
