/**
 * Attesa dei risultati nella modalità immersiva di /scopri — sostituisce
 * `SearchSkeleton` lì soltanto. Un'etichetta che ruota, con la puntina che
 * scende quando la richiesta parte e risale quando arrivano i risultati.
 *
 * `playing`: true finché si aspetta (Gemini + verifica Discogs). La puntina
 * segue via transizione CSS su una classe (`.is-playing`), non un keyframe:
 * è una risposta a uno stato, non motion innescata a caso.
 */
export default function VinylLoader({ playing = true }) {
  return (
    <div
      className="ft-rise flex flex-col items-center gap-5 py-16"
      aria-live="polite"
      aria-busy={playing}
      aria-label={playing ? "Sto cercando i dischi" : "Fatto"}
    >
      <div className="relative w-40 h-40">
        {/* disco: nero, etichetta color accent (l'unico rosso della modalità
            immersiva — lo stesso brand color di sempre, non un colore nuovo) */}
        <div
          className={`ft-vinyl-disc absolute inset-0 rounded-full bg-[#161311]`}
          style={{
            boxShadow: "inset 0 0 0 1px rgba(242,228,205,.08)",
            backgroundImage:
              "repeating-radial-gradient(circle at center, rgba(242,228,205,.05) 0 1px, transparent 1px 6px)",
          }}
        >
          <div className="absolute inset-[38%] rounded-full bg-accent flex items-center justify-center">
            <span className="w-[10%] h-[10%] rounded-full bg-scopri-bg" aria-hidden="true" />
          </div>
        </div>

        {/* braccio + puntina: perno in alto a destra, scende sul disco quando
            playing, risale quando i risultati sono pronti */}
        <div
          className={`ft-vinyl-tonearm absolute -top-2 -right-2 w-20 h-20 ${
            playing ? "is-playing" : ""
          }`}
          aria-hidden="true"
        >
          <div className="absolute top-[14%] right-[14%] w-2 h-2 -mt-1 -mr-1 rounded-full bg-scopri-ink-muted" />
          <div className="absolute top-[14%] right-[16%] w-[3px] h-[62%] origin-top bg-scopri-ink-muted rounded-full" />
        </div>
      </div>

      <p className="font-mono text-[12px] uppercase tracking-meta text-scopri-ink-muted">
        {playing ? "In ascolto…" : "Pronto"}
      </p>
    </div>
  );
}
