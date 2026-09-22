import { FORMATS, CONDITIONS, CURRENCIES, CURRENCY_SYMBOL } from "../../lib/collection";

const field =
  "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-base focus:outline-none focus:border-accent";
const lbl = "text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 block";
const groupTitle = "col-span-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-accent mt-1";

/**
 * Campi del disco in collezione, condivisi tra il flusso "Aggiungi" (con
 * prefill Discogs) e il form di modifica. Presentazionale: { f, set }.
 */
export default function CollectionFields({ f, set }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <p className={groupTitle}>Dati dell'edizione</p>

      <div className="col-span-2">
        <label className={lbl}>Titolo album *</label>
        <input className={field} value={f.title} onChange={(e) => set("title", e.target.value)} required />
      </div>
      <div className="col-span-2">
        <label className={lbl}>Artista *</label>
        <input className={field} value={f.artist} onChange={(e) => set("artist", e.target.value)} required />
      </div>

      <div>
        <label className={lbl}>Anno uscita originale</label>
        <input className={field} inputMode="numeric" value={f.original_year} onChange={(e) => set("original_year", e.target.value)} placeholder="1969" />
      </div>
      <div>
        <label className={lbl}>Anno di questa edizione</label>
        <input className={field} inputMode="numeric" value={f.edition_year} onChange={(e) => set("edition_year", e.target.value)} placeholder="2015" />
      </div>
      <div className="col-span-2">
        <label className={lbl}>Descrizione edizione</label>
        <input className={field} value={f.edition_desc} onChange={(e) => set("edition_desc", e.target.value)} placeholder="Ristampa 180g, vinile blu, gatefold…" />
      </div>

      <div>
        <label className={lbl}>Formato</label>
        <select className={field} value={f.format} onChange={(e) => set("format", e.target.value)}>
          <option value="">Non indicato</option>
          {FORMATS.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      <div>
        <label className={lbl}>Genere</label>
        <input className={field} value={f.genre} onChange={(e) => set("genre", e.target.value)} placeholder="Rock, Jazz, Funk / Soul…" />
      </div>
      <div>
        <label className={lbl}>Paese di stampa</label>
        <input className={field} value={f.country} onChange={(e) => set("country", e.target.value)} placeholder="Italy" />
      </div>
      <div>
        <label className={lbl}>Etichetta</label>
        <input className={field} value={f.label} onChange={(e) => set("label", e.target.value)} />
      </div>
      <div>
        <label className={lbl}>Numero di catalogo</label>
        <input className={field} value={f.catalog_number} onChange={(e) => set("catalog_number", e.target.value)} />
      </div>

      <div className="col-span-2">
        <label className={lbl}>URL copertina</label>
        <input className={field} value={f.cover_url} onChange={(e) => set("cover_url", e.target.value)} placeholder="https://…" />
      </div>

      <p className={groupTitle}>Le tue note</p>

      <div>
        <label className={lbl}>Condizione disco</label>
        <select className={field} value={f.media_condition} onChange={(e) => set("media_condition", e.target.value)}>
          <option value="">Non indicato</option>
          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div>
        <label className={lbl}>Condizione copertina</label>
        <select className={field} value={f.sleeve_condition} onChange={(e) => set("sleeve_condition", e.target.value)}>
          <option value="">Non indicato</option>
          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>

      <label className="col-span-2 flex items-center gap-2 text-sm py-1">
        <input type="checkbox" checked={f.is_sealed} onChange={(e) => set("is_sealed", e.target.checked)} />
        Nuovo / ancora sigillato
      </label>

      <div className="col-span-2">
        <label className={lbl}>Dove l'hai preso</label>
        <input className={field} value={f.acquired_from} onChange={(e) => set("acquired_from", e.target.value)} placeholder="Negozio, mercatino, Discogs, regalo…" />
      </div>

      <div className="col-span-2">
        <label className={lbl}>Prezzo pagato</label>
        <div className="flex gap-2">
          <input
            className={`${field} flex-1`}
            inputMode="decimal"
            value={f.price_paid}
            onChange={(e) => set("price_paid", e.target.value)}
            placeholder="es. 24,90"
          />
          <select
            className={`${field} w-24`}
            value={f.price_currency}
            onChange={(e) => set("price_currency", e.target.value)}
            aria-label="Valuta"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{CURRENCY_SYMBOL[c]} {c}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="col-span-2">
        <label className={lbl}>Note</label>
        <textarea className={field} rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>

      {f.discogs_url && (
        <a
          href={f.discogs_url}
          target="_blank"
          rel="noreferrer"
          className="col-span-2 text-xs text-accent hover:underline inline-flex items-center gap-1.5"
        >
          <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> Vedi questa edizione su Discogs
        </a>
      )}
    </div>
  );
}
