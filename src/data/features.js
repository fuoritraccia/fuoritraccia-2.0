/**
 * Interruttori di visibilità.
 *
 * Servono a togliere una funzione DALL'INTERFACCIA senza togliere il codice
 * che ci sta dietro: quello resta vivo, importato e compilato. È voluto. In
 * questo progetto il codice orfano ha già rotto l'ambiente di sviluppo una
 * volta (`LibraryTeaser.jsx`, vedi CLAUDE.md): un file che nessuno importa più
 * non lo controlla nessuno, e il suo primo import rotto lo si scopre quando
 * `vercel dev` si rifiuta di partire. Con un flag, invece, il percorso resta
 * sotto build e sotto test.
 *
 * Per riaccendere una funzione: `true`, e basta. Non c'è nient'altro da
 * rimettere a posto.
 */

/**
 * Toggle "Nuove scoperte / Dai tuoi salvati" sopra i risultati di `/scopri`.
 *
 * Spento su richiesta: la modalità "salvati" non è in uso adesso. Resta
 * raggiungibile da Libreria → "Scegli per me" (`/scopri?source=favorites`),
 * quindi il percorso e il suo enforcement contro la libreria continuano a
 * funzionare per intero — sparisce solo il modo di attivarla da dentro
 * `/scopri`. Restano al loro posto anche le vie d'uscita verso le nuove
 * scoperte dentro gli stati "non hai salvati" / "accedi": chi arriva da
 * Libreria deve poter uscire.
 */
export const MOSTRA_TOGGLE_SORGENTE = false;

/**
 * Bottone "Riproduci su Spotify" nell'overlay di dettaglio.
 *
 * Spento su richiesta: il codice serve più avanti. Continuano a funzionare il
 * collegamento dell'account in Profilo, `src/lib/spotify.js` e tutto
 * `api/spotify/*` — semplicemente non c'è più un punto da cui far partire
 * l'audio. Da spento l'overlay non interroga nemmeno lo stato del collegamento:
 * era una lettura su Supabase per un bottone che non si vede.
 *
 * NOTA: il bottone "Collega Spotify" in `ProfilePanel` resta visibile. Se un
 * giorno si vuole nascondere tutta la funzione, è l'altro punto da spegnere.
 */
export const MOSTRA_PLAY_SPOTIFY = false;
