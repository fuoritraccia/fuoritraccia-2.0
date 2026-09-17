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
 *
 * TRE CAMPI IN PIÙ, da quando la scheda di dettaglio apre l'album invece di
 * cercarlo:
 *
 * `id`      — il nome corto con cui la piattaforma viaggia fra `api/links.js`
 *             e `PlatformIcon.jsx`. `label` non poteva farlo: è testo
 *             visibile e la preferenza salvata di qualcuno, quindi cambiarlo
 *             è un problema di migrazione, non di refactor.
 *
 * `scheda`  — compare fra i pulsanti "Ascolta su". Tidal e Bandcamp restano
 *             fuori: per loro avremmo solo un link di ricerca, e la scheda
 *             adesso promette di aprire IL disco. Restano però fra le
 *             preferenze, dove la promessa non c'è.
 *
 * `risolta` — il link diretto lo trova il backend (`api/links.js`), che può
 *             anche non trovarlo: in quel caso il pulsante non compare.
 *             `risolta: false` significa invece link costruito qui, sempre
 *             valido — è il caso di Amazon Music, che non ha un'API
 *             self-service e per cui la ricerca è quanto di meglio si possa
 *             fare onestamente.
 */
export const STREAMING = [
  {
    id: "spotify",
    label: "Spotify",
    scheda: true,
    risolta: true,
    url: (q) => `https://open.spotify.com/search/${q}`,
  },
  {
    id: "apple",
    label: "Apple Music",
    scheda: true,
    risolta: true,
    url: (q) => `https://music.apple.com/search?term=${q}`,
  },
  {
    id: "ytmusic",
    label: "YouTube Music",
    scheda: true,
    risolta: true,
    url: (q) => `https://music.youtube.com/search?q=${q}`,
  },
  {
    // YouTube "normale", non Music: e' l'unico di questo elenco che si usa
    // senza abbonamento, ed e' spesso l'unico posto dove un disco fuori
    // catalogo si trova davvero. Non e' un doppione di YouTube Music.
    id: "youtube",
    label: "YouTube",
    scheda: true,
    risolta: true,
    url: (q) => `https://www.youtube.com/results?search_query=${q}`,
  },
  {
    id: "tidal",
    label: "Tidal",
    scheda: false,
    risolta: false,
    url: (q) => `https://tidal.com/search?q=${q}`,
  },
  {
    id: "bandcamp",
    label: "Bandcamp",
    scheda: false,
    risolta: false,
    url: (q) => `https://bandcamp.com/search?q=${q}`,
  },
  {
    // Nessuna API self-service per risolvere l'album: qui il link è e resta
    // una ricerca. Proprio per questo non passa dal backend e non può mancare.
    id: "amazon",
    label: "Amazon Music",
    scheda: true,
    risolta: false,
    url: (q) => `https://music.amazon.com/search/${q}`,
  },
];

/** Solo le etichette, per la validazione della preferenza salvata. */
export const STREAMING_LABELS = STREAMING.map((p) => p.label);

/**
 * Le piattaforme dei pulsanti "Ascolta su", nell'ordine in cui si mostrano.
 * L'ordine è quello di `STREAMING`: prima i tre servizi in abbonamento, poi
 * YouTube, poi Amazon.
 */
export const STREAMING_SCHEDA = STREAMING.filter((p) => p.scheda);

/** Lookup per id, per rimettere insieme label e icona a un link risolto. */
export const STREAMING_BY_ID = Object.fromEntries(STREAMING.map((p) => [p.id, p]));
