const STORAGE_KEY = "fuoritraccia_settings";

// Solo l'italiano ha contenuti reali per ora. Le altre lingue sono già
// selezionabili nell'interfaccia ma restano disabilitate finché non
// implementiamo davvero i18n sui contenuti.
export const LANGUAGES = [
  { code: "it", label: "Italiano", available: true },
  { code: "en", label: "English", available: false },
  { code: "es", label: "Español", available: false },
];

const DEFAULTS = { lang: "it" };

export function getSettings() {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) || {};
    const clean = { lang: parsed.lang || "it" };
    // Migrazione una tantum: rimuove le vecchie chiavi tema/colore, feature superate.
    if ("theme" in parsed || "accent" in parsed) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
    return clean;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(partial) {
  const next = { lang: (partial && partial.lang) || getSettings().lang };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
