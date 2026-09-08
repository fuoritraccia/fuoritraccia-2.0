/**
 * Attesa dei risultati di ricerca. Ricalca la griglia reale pezzo per pezzo —
 * stessa card, stesso quadrato di copertina, stessa prima cella "featured"
 * (orizzontale su mobile, verticale da `sm`) — così quando i dischi arrivano
 * niente si sposta. Il passaggio di luce è sfasato di card in card (`--sk-delay`).
 */
export default function SearchSkeleton({ count = 3 }) {
  const n = Math.max(1, count);

  return (
    <div
      className="ft-rise mt-7 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-6"
      aria-live="polite"
      aria-busy="true"
      aria-label="Sto cercando i dischi"
    >
      {Array.from({ length: n }).map((_, i) => {
        const delay = { "--sk-delay": `${i * 0.14}s` };

        // Prima cella = "la scelta principale": su mobile è una card orizzontale
        // larga due colonne, da `sm` torna una card verticale come le altre.
        if (i === 0) {
          return (
            <div key={i} className="col-span-2 sm:col-span-1">
              <div className="card bg-paper-card p-3 sm:p-2" style={delay}>
                <div className="flex gap-4 sm:flex-col sm:gap-0">
                  <div className="w-32 sm:w-full shrink-0">
                    <div className="skeleton aspect-square w-full rounded" />
                  </div>
                  <div className="min-w-0 flex-1 self-center sm:self-auto sm:px-1 sm:pt-2.5">
                    <div className="skeleton h-2.5 w-28 rounded-pill sm:hidden" />
                    <div className="skeleton h-4 w-4/5 rounded-pill mt-2 sm:mt-0" />
                    <div className="skeleton h-3 w-1/2 rounded-pill mt-2" />
                    <div className="skeleton h-3 w-full rounded-pill mt-3 sm:hidden" />
                    <div className="skeleton h-3 w-2/3 rounded-pill mt-1.5 sm:hidden" />
                  </div>
                </div>
              </div>
            </div>
          );
        }

        return (
          <div key={i}>
            <div className="card bg-paper-card p-2" style={delay}>
              <div className="skeleton aspect-square w-full rounded" />
              <div className="px-1 pt-2.5 pb-1">
                <div className="skeleton h-3.5 w-3/4 rounded-pill" />
                <div className="skeleton h-3 w-1/2 rounded-pill mt-2" />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
