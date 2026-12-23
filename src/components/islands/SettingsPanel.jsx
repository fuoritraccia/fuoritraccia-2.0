import { useState, useEffect } from "react";
import { getSettings, saveSettings } from "../../lib/settings";
import { salvaTema, TEMA_DEFAULT } from "../../lib/tema";

export default function SettingsPanel() {
  // Nel pannello è rimasto il tema e basta. Lingua e piattaforma preferita sono
  // state tolte: la prima offriva due voci disabilitate su tre, la seconda
  // NASCONDEVA quattro pulsanti d'ascolto su cinque — utile solo a chi ascolta
  // sempre nello stesso posto, una perdita secca per tutti gli altri.
  const [settings, setSettings] = useState({ tema: null });

  useEffect(() => {
    setSettings(getSettings());
  }, []);

  function update(partial) {
    setSettings(saveSettings(partial));
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Aspetto della schermata Scopri */}
      <section>
        <h2 className="text-row-title text-ink mb-1">Tema</h2>
        <p className="text-[13px] text-ink-muted mb-3 max-w-prose">
          Vale per tutto il sito e resta su questo dispositivo. Il cambio è
          immediato: non serve ricaricare.
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            ["scuro", "Scuro"],
            ["chiaro", "Chiaro"],
          ].map(([valore, etichetta]) => {
            // `tema: null` = non ha scelto, quindi segue il default: il bottone
            // attivo è quello del default, non nessuno dei due. Un pannello che
            // non mostra nessuna scelta attiva sembra rotto.
            const attivo = (settings.tema || TEMA_DEFAULT) === valore;
            return (
              <button
                key={valore}
                aria-pressed={attivo}
                onClick={() => {
                  // scrive la preferenza E la applica subito: il tema è
                  // globale, quindi il Profilo cambia colore sotto le dita.
                  salvaTema(valore);
                  setSettings(getSettings());
                }}
                className={`tap rounded-pill text-[13px] px-3.5 py-1.5 transition ${
                  attivo
                    ? "bg-accent text-accent-ink font-semibold"
                    : "bg-paper-card text-ink hover:bg-paper-sunk"
                }`}
              >
                {etichetta}
              </button>
            );
          })}
        </div>
      </section>

      <p className="text-[13px] text-ink-muted pt-4">
        Le impostazioni restano su questo dispositivo.
      </p>
    </div>
  );
}
