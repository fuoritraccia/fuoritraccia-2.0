import { supabase, isSupabaseConfigured } from "./supabase";
import { getAuthState } from "./auth";

export const TABLE = "collection_items";

// Valori canonici (coincidono con i CHECK della migration 0001).
export const FORMATS = [
  "Vinile 33 giri",
  "Vinile 45 giri",
  "Vinile 78 giri",
  "CD",
  "Musicassetta",
  "Altro",
];

export const CONDITIONS = [
  { value: "M", label: "Mint (M)" },
  { value: "NM", label: "Near Mint (NM)" },
  { value: "VG+", label: "Very Good Plus (VG+)" },
  { value: "VG", label: "Very Good (VG)" },
  { value: "G+", label: "Good Plus (G+)" },
  { value: "G", label: "Good (G)" },
  { value: "F", label: "Fair (F)" },
  { value: "P", label: "Poor (P)" },
];

/**
 * Definizione dei campi scrivibili. Usata sia dal form manuale sia dalla
 * UI di mappatura colonne dell'import.
 * type: text | year | format | condition | boolean | date | url
 */
export const DB_FIELDS = [
  { key: "title", label: "Titolo album", type: "text", required: true },
  { key: "artist", label: "Artista", type: "text", required: true },
  { key: "original_year", label: "Anno di uscita originale", type: "year" },
  { key: "edition_year", label: "Anno edizione posseduta", type: "year" },
  { key: "edition_desc", label: "Descrizione edizione", type: "text" },
  { key: "format", label: "Formato", type: "format" },
  { key: "genre", label: "Genere", type: "text" },
  { key: "label", label: "Etichetta discografica", type: "text" },
  { key: "catalog_number", label: "Numero di catalogo", type: "text" },
  { key: "country", label: "Paese di stampa", type: "text" },
  { key: "media_condition", label: "Condizione disco", type: "condition" },
  { key: "sleeve_condition", label: "Condizione copertina", type: "condition" },
  { key: "is_sealed", label: "Nuovo / sigillato", type: "boolean" },
  { key: "cover_url", label: "URL copertina", type: "url" },
  { key: "notes", label: "Note", type: "text" },
  { key: "acquired_from", label: "Dove l'hai preso", type: "text" },
  { key: "price_paid", label: "Prezzo pagato", type: "number" },
  { key: "added_at", label: "Data di aggiunta", type: "date" },
];

const REQUIRED_FIELDS = DB_FIELDS.filter((f) => f.required).map((f) => f.key);

// --- Normalizzatori (usati dall'import per non far scartare righe dal CHECK) ---

export function normalizeFormat(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  if (FORMATS.map((f) => f.toLowerCase()).includes(s)) {
    return FORMATS.find((f) => f.toLowerCase() === s);
  }
  if (/\bcd\b|compact disc/.test(s)) return "CD";
  if (/cassett|musicass|\bmc\b|\bk7\b|\btape\b/.test(s)) return "Musicassetta";
  if (/78/.test(s)) return "Vinile 78 giri";
  if (/45|7["']|7\s*in|\bsingle\b|\bep\b/.test(s)) return "Vinile 45 giri";
  if (/33|lp\b|12["']|vinyl|vinile|album/.test(s)) return "Vinile 33 giri";
  return "Altro";
}

export function normalizeCondition(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  if (/near ?mint|^nm$|^m-$|m minus/.test(s)) return "NM";
  if (/mint|^m$/.test(s)) return "M";
  if (/very good ?(\+|plus)|vg ?(\+|plus)|^vg\+?$|^vgp$/.test(s)) return "VG+";
  if (/very good|^vg$/.test(s)) return "VG";
  if (/good ?(\+|plus)|g ?(\+|plus)|^gp$/.test(s)) return "G+";
  if (/good|^g$/.test(s)) return "G";
  if (/fair|^f$/.test(s)) return "F";
  if (/poor|^p$/.test(s)) return "P";
  return null;
}

export function coerceYear(raw) {
  if (raw == null || raw === "") return null;
  const m = String(raw).match(/\d{4}/);
  if (!m) {
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 1860 && n <= 2100 ? n : null;
  }
  const n = parseInt(m[0], 10);
  return n >= 1860 && n <= 2100 ? n : null;
}

export function coerceNumber(raw) {
  if (raw == null || raw === "") return null;
  const n = parseFloat(String(raw).replace(/[^\d.,-]/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export function coerceBool(raw) {
  if (raw == null) return false;
  if (typeof raw === "boolean") return raw;
  return /^(true|1|s[iì]|yes|y|x|sealed|sigillat|nuovo|new)/i.test(String(raw).trim());
}

export function coerceDate(raw) {
  if (raw == null || raw === "") return null;
  if (raw instanceof Date && !isNaN(raw)) return raw.toISOString();
  const d = new Date(raw);
  return isNaN(d) ? null : d.toISOString();
}

const CLEAN = (v) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

/**
 * Costruisce una riga pronta per il DB a partire da un oggetto grezzo del
 * file e da una mappatura { dbFieldKey: fileColumnName }.
 * Restituisce { row, errors: string[] }.
 */
export function buildRow(rawObj, mapping) {
  const row = {};
  for (const field of DB_FIELDS) {
    const col = mapping[field.key];
    if (!col) continue;
    const raw = rawObj[col];
    switch (field.type) {
      case "year":
        row[field.key] = coerceYear(raw);
        break;
      case "format":
        row[field.key] = normalizeFormat(raw);
        break;
      case "condition":
        row[field.key] = normalizeCondition(raw);
        break;
      case "boolean":
        row[field.key] = coerceBool(raw);
        break;
      case "number":
        row[field.key] = coerceNumber(raw);
        break;
      case "date":
        row[field.key] = coerceDate(raw);
        break;
      default:
        row[field.key] = CLEAN(raw);
    }
  }
  const errors = [];
  for (const key of REQUIRED_FIELDS) {
    if (!row[key]) errors.push(`campo obbligatorio mancante: ${key}`);
  }
  return { row, errors };
}

// --- Accesso dati ---

function requireClient() {
  if (!isSupabaseConfigured) throw new Error("Supabase non configurato");
  return supabase;
}

function currentUserId() {
  const id = getAuthState().user?.id;
  if (!id) throw new Error("Devi accedere per gestire la collezione");
  return id;
}

export async function listItems() {
  const { data, error } = await requireClient()
    .from(TABLE)
    .select("*")
    .order("added_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createItem(values) {
  const { data, error } = await requireClient()
    .from(TABLE)
    .insert({ ...values, user_id: currentUserId() })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateItem(id, patch) {
  const { data, error } = await requireClient()
    .from(TABLE)
    .update(patch)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteItem(id) {
  const { error } = await requireClient().from(TABLE).delete().eq("id", id);
  if (error) throw error;
}

/**
 * Inserimento in blocco a batch, non blocca la UI.
 * @param {object[]} rows righe già validate/normalizzate (senza user_id)
 * @param {{ batchSize?: number, onProgress?: (done:number,total:number)=>void }} opts
 * @returns {Promise<{ inserted: number, failed: { index: number, message: string }[] }>}
 */
export async function bulkInsert(rows, { batchSize = 500, onProgress } = {}) {
  const client = requireClient();
  const userId = currentUserId();
  const total = rows.length;
  let inserted = 0;
  const failed = [];

  for (let start = 0; start < total; start += batchSize) {
    const slice = rows.slice(start, start + batchSize);
    const payload = slice.map((r) => ({ ...r, user_id: userId }));
    const { error, count } = await client
      .from(TABLE)
      .insert(payload, { count: "exact" });

    if (error) {
      // il batch intero non è passato: prova riga per riga per isolare i problemi
      for (let i = 0; i < slice.length; i++) {
        const one = { ...slice[i], user_id: userId };
        const res = await client.from(TABLE).insert(one);
        if (res.error) {
          failed.push({ index: start + i, message: res.error.message });
        } else {
          inserted++;
        }
        if (onProgress) onProgress(Math.min(start + i + 1, total), total);
      }
    } else {
      inserted += count ?? slice.length;
    }
    if (onProgress) onProgress(Math.min(start + slice.length, total), total);
  }

  return { inserted, failed };
}

export function decadeOf(year) {
  const y = coerceYear(year);
  return y ? `${Math.floor(y / 10) * 10}s` : null;
}

// --- Sincronizzazione dalla collezione pubblica Discogs ---

function discogsItemToRow(it) {
  return {
    title: (it.title || "").trim(),
    artist: (it.artist || "").trim(),
    // `it.year` viene da `basic_information` della collezione Discogs, ed e'
    // l'anno della STAMPA che possiedi, non dell'album. Scriverlo anche in
    // `original_year` era una bugia silenziosa: "In the Court of the Crimson
    // King" comprato in una ristampa del 2010 risultava del 2010 invece che
    // del 1969. Le due colonne esistono apposta separate, e `original_year`
    // resta VUOTO finche' non lo si sa davvero: l'anno originale sta sul
    // MASTER Discogs, che la collezione non restituisce (lo risolve invece
    // `action:"release"`, la strada "aggiungi da ricerca", che infatti da'
    // l'anno giusto). Meglio non saperlo che saperlo sbagliato.
    original_year: null,
    edition_year: coerceYear(it.year),
    format: normalizeFormat(it.formatRaw),
    genre: CLEAN(it.genre),
    label: CLEAN(it.label),
    catalog_number: CLEAN(it.catno),
    country: CLEAN(it.country),
    media_condition: normalizeCondition(it.mediaCondition),
    sleeve_condition: normalizeCondition(it.sleeveCondition),
    cover_url: CLEAN(it.cover),
    notes: CLEAN(it.userNotes),
    discogs_release_id: it.discogs_release_id || null,
    discogs_url: CLEAN(it.discogsUrl),
  };
}

/**
 * Chiave di confronto artista+titolo: minuscolo, senza accenti, senza
 * punteggiatura e senza le code tipo "(Remastered)" / "[Deluxe Edition]".
 * Serve solo come rete di sicurezza contro i duplicati, non come identità.
 */
function matchKey(artist, title) {
  const norm = (v) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s*[([][^)\]]*[)\]]\s*/g, " ")
      .replace(/[^a-z0-9]+/g, "")
      .trim();
  const a = norm(artist);
  const t = norm(title);
  return a && t ? `${a}|${t}` : "";
}

/**
 * Importa/aggiorna la collezione da Discogs. Aggiunge solo i dischi nuovi;
 * quelli già presenti vengono saltati e non vengono toccati (le note personali
 * restano intatte). Doppio criterio per riconoscerli:
 *  1. `discogs_release_id` — identità esatta della stampa posseduta;
 *  2. artista+titolo normalizzati — rete per i soli dischi inseriti a mano o
 *     da Excel, che un id Discogs non ce l'hanno. Non si applica alle righe
 *     che l'id ce l'hanno: due stampe diverse dello stesso album sono due
 *     dischi diversi in uno scaffale, e vanno importate entrambe.
 * @param {string} username
 * @param {{ onProgress?: (p:{page:number,pages:number,added:number,skipped:number,failed:number})=>void }} opts
 * @returns {Promise<{ added:number, skipped:number, failed:number }>}
 */
export async function syncFromDiscogs(username, { onProgress } = {}) {
  const client = requireClient();
  const userId = currentUserId();
  if (!username) throw new Error("Nessun account Discogs collegato.");

  // cosa c'è già in collezione: id release + chiavi artista/titolo
  const { data: existing, error: exErr } = await client
    .from(TABLE)
    .select("discogs_release_id, artist, title")
    .eq("user_id", userId);
  if (exErr) throw exErr;

  const have = new Set(
    (existing || [])
      .map((r) => Number(r.discogs_release_id))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
  const haveKeys = new Set(
    (existing || [])
      .filter((r) => !r.discogs_release_id)
      .map((r) => matchKey(r.artist, r.title))
      .filter(Boolean)
  );

  let page = 1;
  let pages = 1;
  let added = 0;
  let skipped = 0;
  let failed = 0;

  do {
    const res = await fetch("/.netlify/functions/discogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "collection", username, page }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Sincronizzazione non riuscita.");
    pages = data.pagination?.pages || 1;

    const toInsert = [];
    for (const it of data.items || []) {
      const id = Number(it.discogs_release_id);
      const key = matchKey(it.artist, it.title);
      const known = (id && have.has(id)) || (key && haveKeys.has(key));
      if (known || (!id && !key)) {
        skipped++;
        continue;
      }
      if (id) have.add(id);
      else if (key) haveKeys.add(key);
      toInsert.push({ ...discogsItemToRow(it), user_id: userId });
    }
    if (toInsert.length) {
      const { error, count } = await client.from(TABLE).insert(toInsert, { count: "exact" });
      if (error) failed += toInsert.length;
      else added += count ?? toInsert.length;
    }

    onProgress?.({ page, pages, added, skipped, failed });
    page++;
  } while (page <= pages);

  return { added, skipped, failed };
}

export const CURRENCIES = ["EUR", "USD", "GBP"];
export const CURRENCY_SYMBOL = { EUR: "€", USD: "$", GBP: "£" };

/** Stato iniziale del form (tutte stringhe, pronto per gli input controllati). */
export function emptyItem() {
  return {
    title: "",
    artist: "",
    original_year: "",
    edition_year: "",
    edition_desc: "",
    format: "",
    genre: "",
    label: "",
    catalog_number: "",
    country: "",
    media_condition: "",
    sleeve_condition: "",
    is_sealed: false,
    cover_url: "",
    notes: "",
    acquired_from: "",
    price_paid: "",
    price_currency: "EUR",
    discogs_release_id: null,
    discogs_url: "",
  };
}

/** Prende una riga del DB e la porta nella forma del form (stringhe negli input). */
export function itemToForm(item) {
  const base = emptyItem();
  if (!item) return base;
  const s = (v) => (v == null ? "" : String(v));
  return {
    ...base,
    ...item,
    genre: s(item.genre),
    original_year: s(item.original_year),
    edition_year: s(item.edition_year),
    price_paid: s(item.price_paid),
    price_currency: item.price_currency || "EUR",
    is_sealed: Boolean(item.is_sealed),
  };
}

/** Form -> payload pronto per l'insert/update su collection_items. */
export function toItemPayload(f) {
  const num = (v) => (v === "" || v == null ? null : parseInt(v, 10));
  const str = (v) => {
    const t = (v ?? "").toString().trim();
    return t === "" ? null : t;
  };
  return {
    title: (f.title || "").trim(),
    artist: (f.artist || "").trim(),
    original_year: num(f.original_year),
    edition_year: num(f.edition_year),
    edition_desc: str(f.edition_desc),
    format: f.format || null,
    genre: str(f.genre),
    label: str(f.label),
    catalog_number: str(f.catalog_number),
    country: str(f.country),
    media_condition: f.media_condition || null,
    sleeve_condition: f.sleeve_condition || null,
    is_sealed: Boolean(f.is_sealed),
    cover_url: str(f.cover_url),
    notes: str(f.notes),
    acquired_from: str(f.acquired_from),
    price_paid: coerceNumber(f.price_paid),
    price_currency: f.price_currency || "EUR",
    discogs_release_id: f.discogs_release_id || null,
    discogs_url: str(f.discogs_url),
  };
}
