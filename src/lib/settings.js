const STORAGE_KEY = "fuoritraccia_settings";

export const ACCENTS = {
  orange: { label: "Arancione", color: "#f97316", rgb: "249 115 22", hover: "#ea580c" },
  blue: { label: "Blu", color: "#3b82f6", rgb: "59 130 246", hover: "#2563eb" },
  emerald: { label: "Smeraldo", color: "#10b981", rgb: "16 185 129", hover: "#059669" },
};

// Solo l'italiano ha contenuti reali per ora. Le altre lingue sono già
// selezionabili nell'interfaccia ma restano disabilitate finché non
// implementiamo davvero i18n sui contenuti.
export const LANGUAGES = [
  { code: "it", label: "Italiano", available: true },
  { code: "en", label: "English", available: false },
  { code: "es", label: "Español", available: false },
];

const DEFAULTS = { theme: "dark", accent: "orange", lang: "it" };

export function getSettings() {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  applySettings(next);
  return next;
}

export function applySettings(settings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("light", settings.theme === "light");

  const accent = ACCENTS[settings.accent] || ACCENTS.orange;
  root.style.setProperty("--accent-color", accent.color);
  root.style.setProperty("--accent-color-rgb", accent.rgb);
  root.style.setProperty("--accent-hover", accent.hover);
}
