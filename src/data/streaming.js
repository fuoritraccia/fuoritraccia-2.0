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
 * DUE CAMPI IN PIÙ, da quando la scheda di dettaglio ha imparato ad aprire
 * l'album invece di cercarlo:
 *
 * `id`      — il nome corto con cui la piattaforma viaggia fra `api/links.js`
 *             e `PlatformIcon.jsx`. `label` non poteva farlo: è testo
 *             visibile e la preferenza salvata di qualcuno, quindi cambiarlo
 *             è un problema di migrazione, non di refactor.
 *
 * NOTA: qui dentro ci sono SOLO piattaforme che possono davvero comparire in
 * una scheda. Per un po' l'elenco ne ha contenute due in più (Tidal, Bandcamp)
 * tenute fuori dalle card da un flag ma offerte lo stesso fra le preferenze:
 * sceglierle non faceva niente — il filtro non trovava nulla e ripiegava su
 * "mostrale tutte" — e non lo diceva.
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
    risolta: true,
    url: (q) => `https://open.spotify.com/search/${q}`,
  },
  {
    id: "apple",
    label: "Apple Music",
    risolta: true,
    url: (q) => `https://music.apple.com/search?term=${q}`,
  },
  {
    id: "ytmusic",
    label: "YouTube Music",
    risolta: true,
    url: (q) => `https://music.youtube.com/search?q=${q}`,
  },
  {
    // YouTube "normale", non Music: e' l'unico di questo elenco che si usa
    // senza abbonamento, ed e' spesso l'unico posto dove un disco fuori
    // catalogo si trova davvero. Non e' un doppione di YouTube Music.
    id: "youtube",
    label: "YouTube",
    risolta: true,
    url: (q) => `https://www.youtube.com/results?search_query=${q}`,
  },
  {
    // Nessuna API self-service per risolvere l'album: qui il link è e resta
    // una ricerca. Proprio per questo non passa dal backend e non può mancare.
    id: "amazon",
    label: "Amazon Music",
    risolta: false,
    url: (q) => `https://music.amazon.com/search/${q}`,
  },
];
