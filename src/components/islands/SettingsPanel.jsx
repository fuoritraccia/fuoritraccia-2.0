import { useState, useEffect } from "react";
import { getSettings, saveSettings, LANGUAGES, STREAMING_PLATFORMS } from "../../lib/settings";
import { salvaTema, TEMA_DEFAULT } from "../../lib/tema";
import { useAuth } from "../../hooks/useAuth";
import { getProfile, linkDiscogs, unlinkDiscogs } from "../../lib/profile";

export default function SettingsPanel() {
  const [settings, setSettings] = useState({ lang: "it", streaming: null, tema: null });
  const { user } = useAuth();

  const [profile, setProfile] = useState(null);
  const [dgInput, setDgInput] = useState("");
  const [dgBusy, setDgBusy] = useState(false);
  const [dgMsg, setDgMsg] = useState("");

  useEffect(() => {
    setSettings(getSettings());
  }, []);

  useEffect(() => {
    if (user) getProfile().then(setProfile).catch(() => {});
    else setProfile(null);
  }, [user?.id]);

  function update(partial) {
    setSettings(saveSettings(partial));
  }

  async function connectDiscogs() {
    setDgBusy(true);
    setDgMsg("");
    try {
      const { profile: p, count } = await linkDiscogs(dgInput);
      setProfile(p);
      setDgInput("");
      setDgMsg(count != null ? `Collegato — ${count} dischi trovati su Discogs.` : "Collegato.");
    } catch (err) {
      setDgMsg(err.message || "Collegamento non riuscito.");
    } finally {
      setDgBusy(false);
    }
  }

  async function disconnectDiscogs() {
    setDgBusy(true);
    try {
      await unlinkDiscogs();
      setProfile((p) => ({ ...(p || {}), discogs_username: null }));
      setDgMsg("");
    } finally {
      setDgBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Lingua */}
      <section>
        <h2 className="text-row-title text-ink mb-3">Lingua</h2>
        <div className="flex flex-col gap-2 max-w-xs">
          {LANGUAGES.map((l) => {
            const active = settings.lang === l.code;
            return (
              <button
                key={l.code}
                disabled={!l.available}
                onClick={() => l.available && update({ lang: l.code })}
                className={`flex items-center justify-between text-sm rounded px-4 py-3 transition ${
                  active
                    ? "bg-accent text-accent-ink"
                    : l.available
                    ? "bg-paper-card text-ink hover:bg-paper-sunk"
                    : "bg-paper-card text-ink-muted cursor-not-allowed opacity-60"
                }`}
              >
                <span>{l.label}</span>
                {!l.available && <span className="text-[11px]">presto</span>}
              </button>
            );
          })}
        </div>
      </section>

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

      {/* Piattaforma di streaming preferita */}
      <section>
        <h2 className="text-row-title text-ink mb-1">Piattaforma di streaming preferita</h2>
        <p className="text-[13px] text-ink-muted mb-3 max-w-prose">
          Per ora vale per la riproduzione diretta: il tasto "Riproduci su Spotify" nella
          scheda di un disco compare solo se qui c'è Spotify o se non hai scelto niente.
          Tocca di nuovo la piattaforma selezionata per togliere la preferenza.
        </p>
        <div className="flex flex-wrap gap-2">
          {STREAMING_PLATFORMS.map((s) => {
            const active = settings.streaming === s;
            return (
              <button
                key={s}
                aria-pressed={active}
                onClick={() => update({ streaming: active ? null : s })}
                className={`tap rounded-pill text-[13px] px-3.5 py-1.5 transition ${
                  active
                    ? "bg-accent text-accent-ink font-semibold"
                    : "bg-paper-card text-ink hover:bg-paper-sunk"
                }`}
              >
                {s}
              </button>
            );
          })}
        </div>
      </section>

      {/* Connessioni dati */}
      {user && (
        <section id="discogs" className="scroll-mt-24">
          <h2 className="text-row-title text-ink mb-1">Connessione Discogs</h2>
          <p className="text-[13px] text-ink-muted mb-4 max-w-prose">
            Non è un altro modo per accedere: sei già dentro con Google. Serve solo a leggere i tuoi dati.
          </p>

          <div className="rounded bg-paper-card p-4 max-w-md">
            {profile?.discogs_username ? (
              <>
                <p className="text-sm text-ink-secondary mb-3">
                  Collegato come <span className="text-ink font-medium">{profile.discogs_username}</span>.
                  Sincronizzi dalla{" "}
                  <a href="/libreria?tab=collezione" className="text-accent-text hover:underline">Collezione</a>.
                </p>
                <button
                  onClick={disconnectDiscogs}
                  disabled={dgBusy}
                  className="tap text-[13px] font-medium text-ink-muted hover:text-accent-text transition disabled:opacity-50"
                >
                  Scollega
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-ink-secondary mb-3">
                  Inserisci il tuo username Discogs per importare la tua collezione (deve essere pubblica).
                </p>
                <div className="flex gap-2">
                  <input
                    value={dgInput}
                    onChange={(e) => setDgInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !dgBusy && connectDiscogs()}
                    placeholder="username Discogs"
                    className="flex-1 rounded-pill bg-paper-sunk px-4 py-2 focus:outline-none"
                  />
                  <button
                    onClick={connectDiscogs}
                    disabled={dgBusy || dgInput.trim().length < 2}
                    className="tap rounded-pill bg-accent text-accent-ink font-semibold text-sm px-4 py-2.5 transition disabled:opacity-50 shrink-0"
                  >
                    {dgBusy ? "…" : "Collega"}
                  </button>
                </div>
              </>
            )}
            {dgMsg && <p className="text-[13px] mt-2 text-ink-secondary">{dgMsg}</p>}
          </div>
        </section>
      )}

      <p className="text-[13px] text-ink-muted pt-4">
        La lingua resta su questo dispositivo. Le connessioni sono legate al tuo account.
      </p>
    </div>
  );
}
