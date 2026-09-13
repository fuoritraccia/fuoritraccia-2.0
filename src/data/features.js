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
 * Tutta la funzione Spotify lato interfaccia: il bottone "Riproduci su
 * Spotify" nell'overlay di dettaglio E la sezione "Collega Spotify" in Profilo.
 *
 * È un flag solo perché è una funzione sola, e i due pezzi non hanno senso
 * separati: un bottone che collega l'account per una riproduzione che non
 * esiste è peggio di niente (ci siamo passati, per un commit). Mezza funzione
 * accesa non deve essere uno stato raggiungibile per distrazione.
 *
 * Spento su richiesta: il codice serve più avanti. Restano intatti e
 * funzionanti `api/spotify/*`, `src/lib/spotify.js` e le tabelle
 * `spotify_accounts` / `spotify_oauth_state` — sparisce solo il modo di
 * arrivarci dall'interfaccia. Da spento l'overlay non interroga nemmeno
 * `getSpotifyConnection()`: era una lettura su Supabase all'apertura di ogni
 * card per un bottone che non compare.
 *
 * Chi lo riaccende: sono due superfici, `AlbumDetailOverlay` e `ProfilePanel`,
 * e tornano su insieme.
 */
export const MOSTRA_SPOTIFY = false;
