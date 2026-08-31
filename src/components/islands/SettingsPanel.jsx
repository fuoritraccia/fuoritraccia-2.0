import { useState, useEffect } from "react";
import { getSettings, saveSettings, applySettings, ACCENTS, LANGUAGES } from "../../lib/settings";

export default function SettingsPanel() {
  const [settings, setSettings] = useState({ theme: "dark", accent: "orange", lang: "it" });

  useEffect(() => {
    const s = getSettings();
    setSettings(s);
    applySettings(s);
  }, []);

  function update(partial) {
    setSettings(saveSettings(partial));
  }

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

      <p className="text-xs text-zinc-600 border-t border-white/5 pt-5">
        Le preferenze restano su questo dispositivo e vengono applicate ogni volta che apri il sito.
      </p>
    </div>
  );
}
