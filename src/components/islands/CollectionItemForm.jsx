import { useState } from "react";
import { FORMATS, CONDITIONS, createItem, updateItem } from "../../lib/collection";

const EMPTY = {
  title: "",
  artist: "",
  original_year: "",
  edition_year: "",
  edition_desc: "",
  format: "",
  label: "",
  catalog_number: "",
  country: "",
  media_condition: "",
  sleeve_condition: "",
  is_sealed: false,
  cover_url: "",
  notes: "",
};

function toPayload(f) {
  const num = (v) => (v === "" || v == null ? null : parseInt(v, 10));
  const str = (v) => {
    const s = (v ?? "").trim();
    return s === "" ? null : s;
  };
  return {
    title: f.title.trim(),
    artist: f.artist.trim(),
    original_year: num(f.original_year),
    edition_year: num(f.edition_year),
    edition_desc: str(f.edition_desc),
    format: f.format || null,
    label: str(f.label),
    catalog_number: str(f.catalog_number),
    country: str(f.country),
    media_condition: f.media_condition || null,
    sleeve_condition: f.sleeve_condition || null,
    is_sealed: Boolean(f.is_sealed),
    cover_url: str(f.cover_url),
    notes: str(f.notes),
  };
}

export default function CollectionItemForm({ item, onClose, onSaved }) {
  const editing = Boolean(item?.id);
  const [f, setF] = useState(() =>
    item ? { ...EMPTY, ...item, original_year: item.original_year ?? "", edition_year: item.edition_year ?? "" } : { ...EMPTY }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function set(k, v) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!f.title.trim() || !f.artist.trim()) {
      setError("Titolo e artista sono obbligatori.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = toPayload(f);
      const saved = editing ? await updateItem(item.id, payload) : await createItem(payload);
      onSaved?.(saved, editing);
      onClose?.();
    } catch (err) {
      setError(err.message || "Salvataggio non riuscito.");
      setSaving(false);
    }
  }

  const field =
    "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent";
  const lbl = "text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 block";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="glass w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl flex flex-col max-h-[92vh]"
      >
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="font-bold">{editing ? "Modifica disco" : "Aggiungi disco"}</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="p-2 text-zinc-400 hover:text-zinc-100">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 gap-3">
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
            <label className={lbl}>Anno edizione posseduta</label>
            <input className={field} inputMode="numeric" value={f.edition_year} onChange={(e) => set("edition_year", e.target.value)} placeholder="2015" />
          </div>
          <div className="col-span-2">
            <label className={lbl}>Descrizione edizione</label>
            <input className={field} value={f.edition_desc} onChange={(e) => set("edition_desc", e.target.value)} placeholder="Ristampa 180g, vinile blu, gatefold…" />
          </div>

          <div>
            <label className={lbl}>Formato</label>
            <select className={field} value={f.format} onChange={(e) => set("format", e.target.value)}>
              <option value="">—</option>
              {FORMATS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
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

          <div>
            <label className={lbl}>Condizione disco</label>
            <select className={field} value={f.media_condition} onChange={(e) => set("media_condition", e.target.value)}>
              <option value="">—</option>
              {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className={lbl}>Condizione copertina</label>
            <select className={field} value={f.sleeve_condition} onChange={(e) => set("sleeve_condition", e.target.value)}>
              <option value="">—</option>
              {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>

          <label className="col-span-2 flex items-center gap-2 text-sm py-1">
            <input type="checkbox" checked={f.is_sealed} onChange={(e) => set("is_sealed", e.target.checked)} />
            Nuovo / ancora sigillato
          </label>

          <div className="col-span-2">
            <label className={lbl}>URL copertina</label>
            <input className={field} value={f.cover_url} onChange={(e) => set("cover_url", e.target.value)} placeholder="https://…" />
          </div>
          <div className="col-span-2">
            <label className={lbl}>Note</label>
            <textarea className={field} rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>

          {error && <p className="col-span-2 text-sm text-red-400">{error}</p>}
        </div>

        <div className="p-4 border-t border-white/10 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100">
            Annulla
          </button>
          <button type="submit" disabled={saving} className="bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-lg transition disabled:opacity-50">
            {saving ? "Salvataggio…" : editing ? "Salva modifiche" : "Aggiungi"}
          </button>
        </div>
      </form>
    </div>
  );
}
