/**
 * Piattaforme di streaming: sorgente UNICA.
 *
 * Prima le liste erano due e non coincidevano: i link "Apri su"
 * dell'overlay conoscevano Spotify, Apple Music, Amazon Music e YouTube,
 * mentre le preferenze in SettingsPanel offrivano Spotify, Apple Music,
 * YouTube Music, Tidal e Bandcamp. Solo due nomi stavano in entrambe:
 * filtrare i link sulla preferenza avrebbe lasciato la sezione VUOTA per chi
 * sceglieva Tidal, Bandcamp o YouTube Music.
 *
 * Da qui in poi si aggiunge una piattaforma in un posto solo: compare
 * insieme fra i bottoni delle preferenze e fra i link.
 *
 * `label` è anche il valore salvato in `settings.streaming` — niente id
 * paralleli da tenere allineati.
 * `url` è una funzione pura che riceve la query già codificata: nessun
 * side-effect qui dentro, è un modulo `data/` (vedi CLAUDE.md, "Isole vs lib").
 */
export const STREAMING = [
  {
    label: "Spotify",
    url: (q) => `https://open.spotify.com/search/${q}`,
  },
  {
    label: "Apple Music",
    url: (q) => `https://music.apple.com/search?term=${q}`,
  },
  {
    label: "YouTube Music",
    url: (q) => `https://music.youtube.com/search?q=${q}`,
  },
  {
    // YouTube "normale", non Music: e' l'unico di questo elenco che si usa
    // senza abbonamento, ed e' spesso l'unico posto dove un disco fuori
    // catalogo si trova davvero. Non e' un doppione di YouTube Music.
    label: "YouTube",
    url: (q) => `https://www.youtube.com/results?search_query=${q}`,
  },
  {
    label: "Tidal",
    url: (q) => `https://tidal.com/search?q=${q}`,
  },
  {
    label: "Bandcamp",
    url: (q) => `https://bandcamp.com/search?q=${q}`,
  },
  {
    label: "Amazon Music",
    url: (q) => `https://music.amazon.com/search/${q}`,
  },
];

/** Solo le etichette, per la validazione della preferenza salvata. */
export const STREAMING_LABELS = STREAMING.map((p) => p.label);
