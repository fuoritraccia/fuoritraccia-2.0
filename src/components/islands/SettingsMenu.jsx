import { useState, useEffect, useRef } from "react";
import { getSettings, saveSettings, applySettings, ACCENTS, LANGUAGES } from "../../lib/settings";

export default function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState({ theme: "dark", accent: "orange", lang: "it" });
  const ref = useRef(null);

  useEffect(() => {
    const s = getSettings();
    setSettings(s);
    applySettings(s);
  }, []);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onEscape(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  function update(partial) {
    const next = saveSettings(partial);
    setSettings(next);
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Impostazioni"
        aria-expanded={open}
        className={`w-10 h-10 rounded-xl border flex items-center justify-center transition ${
          open
            ? "bg-accent/15 border-accent/30 text-accent"
            : "bg-white/4 border-white/8 text-zinc-300 hover:text-accent hover:border-accent/25 hover:bg-accent/5"
        }`}
      >
        <i className="fa-solid fa-sliders text-sm"></i>
      </button>

      {open && (
        <div className="absolute right-0 mt-3 w-72 glass rounded-2xl overflow-hidden z-50 shadow-2xl shadow-black/50 animate-[fadeIn_.18s_ease-out]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
            <span className="text-sm font-semibold flex items-center gap-2">
              <i className="fa-solid fa-sliders text-accent text-xs"></i> Impostazioni
            </span>
            <button
              onClick={() => setOpen(false)}
              aria-label="Chiudi"
              className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-white/8 transition"
            >
              <i className="fa-solid fa-xmark text-xs"></i>
            </button>
          </div>

          <div className="p-4 flex flex-col gap-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 mb-2.5">Tema</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "dark", label: "Scuro", icon: "fa-moon" },
                  { value: "light", label: "Chiaro", icon: "fa-sun" },
                ].map((t) => {
                  const active = settings.theme === t.value;
                  return (
                    <button
                      key={t.value}
                      onClick={() => update({ theme: t.value })}
                      className={`relative flex flex-col items-center gap-1.5 text-xs font-medium rounded-xl px-3 py-3 transition border ${
                        active
                          ? "bg-accent/12 border-accent/35 text-accent"
                          : "bg-white/3 border-white/8 text-zinc-400 hover:text-zinc-200 hover:border-white/15"
                      }`}
                    >
                      {active && (
                        <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-accent flex items-center justify-center">
                          <i className="fa-solid fa-check text-[7px] text-ink"></i>
                        </span>
                      )}
                      <i className={`fa-solid ${t.icon} text-base`}></i>
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 mb-2.5">Colore</p>
              <div className="flex items-center gap-3">
                {Object.entries(ACCENTS).map(([key, a]) => {
                  const active = settings.accent === key;
                  return (
                    <button
                      key={key}
                      onClick={() => update({ accent: key })}
                      aria-label={a.label}
                      title={a.label}
                      className="relative w-9 h-9 rounded-full flex items-center justify-center transition hover:scale-110"
                      style={{
                        backgroundColor: a.color,
                        boxShadow: active
                          ? `0 0 0 2px #0c0c11, 0 0 0 4px ${a.color}`
                          : "0 0 0 1px rgba(255,255,255,.12)",
                      }}
                    >
                      {active && <i className="fa-solid fa-check text-[11px] text-black/70"></i>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 mb-2.5">Lingua</p>
              <div className="flex flex-col gap-1.5">
                {LANGUAGES.map((l) => {
                  const active = settings.lang === l.code;
                  return (
                    <button
                      key={l.code}
                      disabled={!l.available}
                      onClick={() => l.available && update({ lang: l.code })}
                      className={`flex items-center justify-between text-xs rounded-lg px-3 py-2.5 transition border ${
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
