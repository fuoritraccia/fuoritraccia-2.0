import { useState } from "react";
import ModalShell from "./ModalShell";
import { FORMATS, STATUSES, CONDITIONS, CURRENCIES, CURRENCY_SYMBOL, updateCopy, deleteCopy } from "../../lib/collection";

const field = "w-full rounded bg-paper-sunk px-3 py-2 text-base focus:outline-none";
const label = "block text-[12px] font-mono uppercase tracking-meta text-ink-muted mb-1";

const emptyToNull = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

/** Dettagli di UNA copia (condizioni, prezzo, edizione, note…). Tutti i campi sono facoltativi. */
export default function CopyEditor({ album, copy, onClose }) {
  const [f, setF] = useState({
    format: copy.format,
    status: copy.status,
    edition_desc: copy.edition_desc || "",
    edition_year: copy.edition_year ?? "",
    label: copy.label || "",
    catalog_number: copy.catalog_number || "",
    country: copy.country || "",
    media_condition: copy.media_condition || "",
    sleeve_condition: copy.sleeve_condition || "",
    is_sealed: Boolean(copy.is_sealed),
    price_paid: copy.price_paid ?? "",
    price_currency: copy.price_currency || "EUR",
    acquired_from: copy.acquired_from || "",
    acquired_at: copy.acquired_at || "",
    downloaded: Boolean(copy.downloaded),
    notes: copy.notes || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const isDigital = f.format === "digitale";
  const isDisc = f.format === "vinile" || f.format === "cd";

  async function save(e) {
    e.preventDefault();
    setError("");
    const year = emptyToNull(f.edition_year);
    if (year !== null && !(Number(year) >= 1860 && Number(year) <= 2100)) {
      return setError("L'anno dell'edizione non è valido.");
    }
    const price = emptyToNull(f.price_paid);
    if (price !== null && !(Number(price) >= 0)) return setError("Il prezzo non è valido.");

    setBusy(true);
    try {
      await updateCopy(copy.id, {
        format: f.format,
        status: f.status,
        edition_desc: emptyToNull(f.edition_desc),
        edition_year: year === null ? null : Number(year),
        label: emptyToNull(f.label),
        catalog_number: emptyToNull(f.catalog_number),
        country: emptyToNull(f.country),
        media_condition: isDisc ? emptyToNull(f.media_condition) : null,
        sleeve_condition: isDisc ? emptyToNull(f.sleeve_condition) : null,
        is_sealed: f.is_sealed,
        price_paid: price === null ? null : Number(price),
        price_currency: f.price_currency,
        acquired_from: emptyToNull(f.acquired_from),
        acquired_at: emptyToNull(f.acquired_at),
        downloaded: isDigital ? f.downloaded : false,
        notes: emptyToNull(f.notes),
      });
      onClose();
    } catch (err) {
      setError(err?.message || "Salvataggio non riuscito.");
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Eliminare questa copia? L'album resta in libreria.")) return;
    setBusy(true);
    try {
      await deleteCopy(copy.id);
      onClose();
    } catch (err) {
      setError(err?.message || "Eliminazione non riuscita.");
      setBusy(false);
    }
  }

  return (
    <ModalShell title={`${album.title} — dettagli copia`} onClose={onClose} wide>
      <p className="text-sm text-ink-muted -mt-2 mb-4">{album.artist}</p>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Formato</label>
            <select className={field} value={f.format} onChange={(e) => set("format", e.target.value)}>
              {FORMATS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Stato</label>
            <select className={field} value={f.status} onChange={(e) => set("status", e.target.value)}>
              {STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className={label}>Edizione (es. ristampa 180g, deluxe, vinile colorato)</label>
          <input className={field} value={f.edition_desc} onChange={(e) => set("edition_desc", e.target.value)} />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={label}>Anno stampa</label>
            <input className={field} inputMode="numeric" value={f.edition_year} onChange={(e) => set("edition_year", e.target.value)} />
          </div>
          <div>
            <label className={label}>Etichetta</label>
            <input className={field} value={f.label} onChange={(e) => set("label", e.target.value)} />
          </div>
          <div>
            <label className={label}>N. catalogo</label>
            <input className={field} value={f.catalog_number} onChange={(e) => set("catalog_number", e.target.value)} />
          </div>
        </div>

        {isDisc && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Condizioni disco</label>
              <select className={field} value={f.media_condition} onChange={(e) => set("media_condition", e.target.value)}>
                <option value="">—</option>
                {CONDITIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Condizioni copertina</label>
              <select className={field} value={f.sleeve_condition} onChange={(e) => set("sleeve_condition", e.target.value)}>
                <option value="">—</option>
                {CONDITIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className={label}>Prezzo pagato</label>
            <div className="flex gap-2">
              <input className={field} inputMode="decimal" value={f.price_paid} onChange={(e) => set("price_paid", e.target.value)} />
              <select className="rounded bg-paper-sunk px-2 text-base" value={f.price_currency} onChange={(e) => set("price_currency", e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{CURRENCY_SYMBOL[c]} {c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={label}>Data acquisto</label>
            <input type="date" className={field} value={f.acquired_at} onChange={(e) => set("acquired_at", e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Acquistato da</label>
            <input className={field} value={f.acquired_from} onChange={(e) => set("acquired_from", e.target.value)} />
          </div>
          <div>
            <label className={label}>Paese di stampa</label>
            <input className={field} value={f.country} onChange={(e) => set("country", e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-5">
          {isDisc && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={f.is_sealed} onChange={(e) => set("is_sealed", e.target.checked)} />
              Sigillato
            </label>
          )}
          {isDigital && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={f.downloaded} onChange={(e) => set("downloaded", e.target.checked)} />
              Già scaricato sul player
            </label>
          )}
        </div>

        <div>
          <label className={label}>Note</label>
          <textarea rows={3} className={field} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>

        {error && <p className="text-sm text-accent-text">{error}</p>}

        <div className="flex items-center justify-between gap-3 pt-1">
          <button type="button" onClick={remove} disabled={busy} className="tap text-[13px] text-ink-muted hover:text-accent-text underline">
            Elimina questa copia
          </button>
          <button type="submit" disabled={busy} className="tap rounded-pill bg-accent text-accent-ink text-[14px] font-semibold px-5 py-2.5 disabled:opacity-60">
            {busy ? "Salvo…" : "Salva"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
