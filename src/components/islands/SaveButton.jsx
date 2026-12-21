import { useState } from "react";
import { addToLibrary, findEntry } from "../../lib/collection";
import { requireAuth } from "../../lib/auth";
import { useLibrary } from "../../hooks/useLibrary";

/**
 * Un solo pulsante: "Aggiungi ai salvati". Una volta nel catalogo, formato e stato
 * (vinile, CD, digitale; ce l'ho, lo voglio) si decidono lì, non qui.
 * album: { artist, title, year, coverUrl }
 */
export default function SaveButton({ album }) {
  useLibrary(); // si aggiorna quando il catalogo cambia
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = Boolean(findEntry(album.artist, album.title));

  function save() {
    setError("");
    requireAuth({
      type: "save-album",
      payload: { album },
      run: async () => {
        setBusy(true);
        try {
          await addToLibrary({ title: album.title, artist: album.artist, year: album.year, coverUrl: album.coverUrl });
        } catch (err) {
          setError(err?.message || "Non sono riuscito a salvare l'album.");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  if (saved) {
    return (
      <p className="text-[12px] font-semibold text-ink-muted" aria-live="polite">
        ✓ Nel catalogo
      </p>
    );
  }
  return (
    <div>
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="tap rounded-pill bg-accent text-accent-ink text-[12px] font-semibold px-3.5 py-1.5 transition hover:bg-accent-hover disabled:opacity-60"
      >
        {busy ? "Salvo…" : "+ Aggiungi ai salvati"}
      </button>
      {error && <p className="text-[12px] text-accent-text mt-1.5">{error}</p>}
    </div>
  );
}
