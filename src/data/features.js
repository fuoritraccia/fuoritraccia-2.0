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
 * raggiungibile da Libreria → "Scegli per me" (`/?source=favorites`),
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

/**
 * Tema del sito: `true` = scuro, ed è il default.
 *
 * Nasce come esperimento sulla sola schermata Scopri; il confronto è stato
 * fatto e **ha vinto lo scuro**, che ora vale per tutto il sito — Home,
 * Libreria, Profilo, pagine statiche, modali della Collezione. È stato
 * possibile solo dopo aver convertito la palette di Tailwind a variabili CSS:
 * finché erano esadecimali fissi, il tema scuro era una lista di override
 * classe per classe che reggeva su una schermata e non oltre.
 *
 * Resta un flag e non una costante sepolta perché è il valore che vede un
 * visitatore nuovo, ed è la prima cosa che si vorrebbe poter cambiare.
 * Chi vuole il chiaro lo sceglie dal **Profilo**, e la scelta resta
 * (localStorage, `settings.tema`). `?tema=` continua a funzionare come
 * override della sola sessione: è la via rapida per aprire il sito nell'altro
 * tema senza cambiare la preferenza.
 */
export const TEMA_SCURO = true;

/**
 * Link DIRETTI all'album (Spotify/Apple/YouTube risolti da `api/links.js`)
 * al posto dei link di ricerca nella scheda di dettaglio.
 *
 * Spento su richiesta, e la ragione non è tecnica: **dello stesso disco
 * esistono la versione normale e la deluxe**, spesso anche remaster e
 * ristampe. Un link diretto sceglie l'edizione al posto dell'utente, e sbaglia
 * in silenzio — nessuno si accorge di stare ascoltando la deluxe se non voleva.
 * La ricerca lascia la scelta a chi ascolta, che è l'unico che sa quale vuole.
 * In più è istantanea: non c'è nessun giro di rete prima di mostrare i
 * pulsanti.
 *
 * Da spento NON si chiama `/api/links`: niente attesa, niente scheletri, e
 * soprattutto nessuna ricerca YouTube consumata dalla quota.
 *
 * Restano vivi e compilati `api/links.js`, `src/lib/albumLinks.js` e la
 * migration `0008` (mai eseguita): se un giorno si volesse il link diretto
 * *solo dove esiste una sola edizione*, il pezzo difficile è già scritto.
 * A riaccenderlo così com'è, però, si torna al problema delle edizioni: è una
 * funzione decisa contro, non rimandata.
 */
export const LINK_DIRETTI_ALBUM = false;

/**
 * SEZIONE 2 di `/scopri`: la chat libera su temi musicali (`MusicChat.jsx`),
 * che si apre dall'icona nella barra del marchio.
 *
 * Acceso: è una funzione richiesta, non un esperimento. Il flag c'è perché è
 * la prima versione minima di una superficie nuova — se dovesse dare fastidio
 * o costare troppo in chiamate al modello, si spegne da qui senza togliere
 * niente, e senza lasciare un file orfano che nessuno compila più.
 *
 * Da spento sparisce l'unico punto d'ingresso (l'icona), e con lui la chat:
 * la Sezione 1 — atmosfera, tre album, "Affina" — non se ne accorge, perché
 * la chat vive in un overlay sopra lo stage e non ne tocca né il layout né
 * lo stato.
 */
export const MOSTRA_CHAT_MUSICA = true;
