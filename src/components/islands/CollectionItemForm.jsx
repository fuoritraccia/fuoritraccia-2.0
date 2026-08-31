import { useState } from "react";
import { itemToForm, toItemPayload, createItem, updateItem } from "../../lib/collection";
import CollectionFields from "./CollectionFields";

/**
 * Modale per la MODIFICA di un disco in collezione (l'aggiunta passa da
 * CollectionAddFlow). Se `item` è null, funziona anche come inserimento manuale.
 */
export default function CollectionItemForm({ item, onClose, onSaved }) {
  const editing = Boolean(item?.id);
  const [f, setF] = useState(() => itemToForm(item));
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
      const payload = toItemPayload(f);
      const saved = editing ? await updateItem(item.id, payload) : await createItem(payload);
      onSaved?.(saved, editing);
      onClose?.();
    } catch (err) {
      setError(err.message || "Salvataggio non riuscito.");
      setSaving(false);
    }
  }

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

        <div className="flex-1 overflow-y-auto p-4">
          <CollectionFields f={f} set={set} />
          {error && <p className="text-sm text-red-400 mt-3">{error}</p>}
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
