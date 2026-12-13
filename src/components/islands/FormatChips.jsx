import { useState } from "react";
import { CHIP_FORMATS, cycleFormat, formatState, findEntry, formatLabel } from "../../lib/collection";
import { requireAuth } from "../../lib/auth";
import { useLibrary } from "../../hooks/useLibrary";

const STYLE = {
  none: "bg-paper-sunk text-ink-muted hover:text-ink",
  desiderato: "bg-paper-card text-ink border border-dashed border-ink-muted",
  posseduto: "bg-accent text-accent-ink",
  da_vendere: "bg-paper-sunk text-ink border border-ink-muted",
};
const PREFIX = { none: "", desiderato: "+ ", posseduto: "✓ ", da_vendere: "↗ " };
const STATE_TEXT = { none: "non in lista", desiderato: "lo voglio", posseduto: "ce l'ho", da_vendere: "da vendere" };

/**
 * I pulsanti-formato di un album. Un tap cambia lo stato di quel formato:
 *   nessuno → "lo voglio" (tratteggiato) → "ce l'ho" (pieno) → nessuno.
 * Funziona sia per album già in libreria sia per un preferito appena scoperto
 * (in quel caso crea l'album in libreria con la prima copia).
 *
 * album: { artist, title, year, coverUrl }
 */
export default function FormatChips({ album }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useLibrary(); // si riaggiorna a ogni cambio della libreria
  const entry = findEntry(album.artist, album.title);

  async function tap(format) {
    setError("");
    requireAuth({
      type: "cycle-format",
      payload: { album, format },
      run: async () => {
        setBusy(format);
        try {
          await cycleFormat(album, format, (cur) =>
            window.confirm(`Togliere ${album.title} dal formato ${formatLabel(format)}?`)
          );
        } catch (err) {
          setError(err?.message || "Non sono riuscito ad aggiornare il formato.");
        } finally {
          setBusy("");
        }
      },
    });
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Formati di ${album.title}`}>
        {CHIP_FORMATS.map((f) => {
          const st = formatState(entry, f.id);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => tap(f.id)}
              disabled={busy === f.id}
              aria-label={`${f.label}: ${STATE_TEXT[st.status]}. Tocca per cambiare.`}
              aria-pressed={st.status === "posseduto"}
              className={`tap rounded-pill px-3 py-1 text-[12px] font-semibold transition disabled:opacity-60 ${STYLE[st.status]}`}
            >
              {PREFIX[st.status]}
              {f.short}
              {st.count > 1 ? ` ×${st.count}` : ""}
            </button>
          );
        })}
      </div>
      {error && <p className="text-[12px] text-accent-text mt-1.5">{error}</p>}
    </div>
  );
}
