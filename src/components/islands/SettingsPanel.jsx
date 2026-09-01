import { useState, useEffect } from "react";
import { getSettings, saveSettings, applySettings, ACCENTS, LANGUAGES } from "../../lib/settings";
import { useAuth } from "../../hooks/useAuth";
import { getProfile, linkDiscogs, unlinkDiscogs } from "../../lib/profile";

export default function SettingsPanel() {
  const [settings, setSettings] = useState({ theme: "dark", accent: "orange", lang: "it" });
  const { user } = useAuth();

  const [profile, setProfile] = useState(null);
  const [dgInput, setDgInput] = useState("");
  const [dgBusy, setDgBusy] = useState(false);
  const [dgMsg, setDgMsg] = useState("");

  useEffect(() => {
    const s = getSettings();
    setSettings(s);
    applySettings(s);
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

  const field = "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-accent";

  return (
    <div className="flex flex-col gap-10">
      {/* Tema */}
      <section>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 mb-3">Tema</p>
        <div className="grid grid-cols-2 gap-3 max-w-xs">
          {[
            { value: "dark", label: "Scuro", icon: "fa-moon" },
            { value: "light", label: "Chiaro", icon: "fa-sun" },
          ].map((t) => {
            const active = settings.theme === t.value;
            return (
              <button
                key={t.value}
                onClick={() => update({ theme: t.value })}
                className={`relative flex flex-col items-center gap-1.5 text-sm font-medium rounded-xl px-3 py-4 transition border ${
                  active
                    ? "bg-accent/12 border-accent/35 text-accent"
                    : "bg-white/3 border-white/8 text-zinc-400 hover:text-zinc-200 hover:border-white/15"
                }`}
              >
                {active && (
                  <span className="absolute top-2 right-2 w-3.5 h-3.5 rounded-full bg-accent flex items-center justify-center">
                    <i className="fa-solid fa-check text-[7px] text-ink"></i>
                  </span>
                )}
                <i className={`fa-solid ${t.icon} text-lg`}></i>
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Colore accento */}
      <section>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 mb-3">Colore</p>
        <div className="flex items-center gap-4">
          {Object.entries(ACCENTS).map(([key, a]) => {
            const active = settings.accent === key;
            return (
              <button
                key={key}
                onClick={() => update({ accent: key })}
                aria-label={a.label}
                title={a.label}
                className="relative w-11 h-11 rounded-full flex items-center justify-center transition hover:scale-110"
                style={{
                  backgroundColor: a.color,
                  boxShadow: active
                    ? `0 0 0 2px #0c0c11, 0 0 0 4px ${a.color}`
                    : "0 0 0 1px rgba(255,255,255,.12)",
                }}
              >
                {active && <i className="fa-solid fa-check text-xs text-black/70"></i>}
              </button>
            );
          })}
        </div>
      </section>

      {/* Lingua */}
      <section>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 mb-3">Lingua</p>
        <div className="flex flex-col gap-2 max-w-xs">
          {LANGUAGES.map((l) => {
            const active = settings.lang === l.code;
            return (
              <button
                key={l.code}
                disabled={!l.available}
                onClick={() => l.available && update({ lang: l.code })}
                className={`flex items-center justify-between text-sm rounded-lg px-4 py-3 transition border ${
                  active
                    ? "bg-accent/12 border-accent/35 text-accent"
                    : l.available
                    ? "bg-white/3 border-white/8 text-zinc-300 hover:text-zinc-100 hover:border-white/15"
                    : "bg-white/[.02] border-white/5 text-zinc-600 cursor-not-allowed"
                }`}
              >
                <span className="flex items-center gap-2">
                  {active && <i className="fa-solid fa-check text-[10px]"></i>}
                  {l.label}
                </span>
                {!l.available && (
                  <span className="text-[9px] uppercase tracking-wider bg-white/5 px-1.5 py-0.5 rounded">
                    presto
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Connessioni dati */}
      {user && (
        <section id="discogs" className="border-t border-white/5 pt-8 scroll-mt-24">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 mb-1">Connessioni</p>
          <p className="text-xs text-zinc-500 mb-4">
            Non è un altro modo per accedere: sei già dentro con Google. Serve solo a leggere i tuoi dati.
          </p>

          <div className="rounded-xl border border-white/8 bg-white/3 p-4 max-w-md">
            <div className="flex items-center gap-2 mb-1">
              <i className="fa-solid fa-record-vinyl text-accent"></i>
              <span className="font-semibold text-sm">Discogs</span>
            </div>

            {profile?.discogs_username ? (
              <>
                <p className="text-sm text-zinc-400 mb-3">
                  Collegato come <span className="text-zinc-200 font-medium">{profile.discogs_username}</span>.
                  Sincronizzi la collezione dalla pagina <a href="/collezione" className="text-accent hover:underline">Collezione</a>.
                </p>
                <button
                  onClick={disconnectDiscogs}
                  disabled={dgBusy}
                  className="tap text-xs font-medium text-zinc-400 hover:text-red-400 transition disabled:opacity-50"
                >
                  Scollega
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-zinc-400 mb-3">
                  Inserisci il tuo username Discogs per importare la tua collezione (deve essere pubblica).
                </p>
                <div className="flex gap-2">
                  <input
                    value={dgInput}
                    onChange={(e) => setDgInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !dgBusy && connectDiscogs()}
                    placeholder="username Discogs"
                    className={`${field} flex-1`}
                  />
                  <button
                    onClick={connectDiscogs}
                    disabled={dgBusy || dgInput.trim().length < 2}
                    className="tap bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-4 py-2.5 rounded-lg transition disabled:opacity-50 shrink-0"
                  >
                    {dgBusy ? "…" : "Collega"}
                  </button>
                </div>
              </>
            )}
            {dgMsg && <p className="text-xs mt-2 text-zinc-400">{dgMsg}</p>}
          </div>
        </section>
      )}

      <p className="text-xs text-zinc-600 border-t border-white/5 pt-5">
        Tema, colore e lingua restano su questo dispositivo. Le connessioni sono legate al tuo account.
      </p>
    </div>
  );
}
