import { useState, useEffect } from "react";
import { readCover, writeCover } from "../../lib/coverCache";

/** Quante "corsie" di partenza per le copertine fuori schermo. Il ritardo e'
 *  `(index % SCAGLIONI) * 350ms`, quindi al massimo 2,45s invece di crescere
 *  all'infinito con la lunghezza della lista. */
const SCAGLIONI = 8;

const TINTS = ["bg-cover-rust", "bg-cover-pine", "bg-cover-plum"];

/**
 * SOLO iTunes viene servito a piu' misure. Non e' una semplificazione: e' il
 * risultato di una misura, e la scelta opposta era una regressione.
 *
 * Chiedere a una fonte una misura che nessuno le ha mai chiesto puo' costare
 * carissimo, perche' la CDN la genera al volo. Misurato sulle immagini vere,
 * prima richiesta / seconda:
 *   iTunes (mzstatic)   600: 80ms  400: 18ms  300: 17ms   — nessuna penalita'
 *   Last.fm (Fastly)    600: 79ms (gia' calda)
 *                       400: 2168ms poi 27ms
 *                       300: 1095ms poi 29ms   <-- due secondi alla prima
 *
 * Il 600 di Last.fm e' caldo perche' e' l'unica misura che il sito abbia mai
 * chiesto; 300 e 400 no. Un srcset che le introduce fa aspettare due secondi
 * la PRIMA visualizzazione di ogni copertina — esattamente il contrario dello
 * scopo. Stesso ragionamento per Cover Art Archive: `cover.js` in fase di
 * risoluzione fa una HEAD su `front-500`, quindi quella e' calda e `front-250`
 * no (e CAA reindirizza comunque ad archive.org, 1-2 secondi di suo).
 *
 * Morale per chi un giorno volesse riaggiungerle: misurare a CACHE FREDDA,
 * con un album mai toccato prima. Una HEAD di prova scalda l'URL che stai per
 * misurare, e il test si mente da solo — e' successo.
 */
const FONTI_RIDIMENSIONABILI = [
  {
    test: /mzstatic\.com/,
    misure: [300, 400, 600],
    sostituisci: (u, m) => u.replace(/\/\d+x\d+([a-z]*)\.(jpe?g|png)/i, `/${m}x${m}$1.$2`),
  },
];

function coverSrcSet(url) {
  if (!url) return undefined;
  const fonte = FONTI_RIDIMENSIONABILI.find((f) => f.test.test(url));
  if (!fonte) return undefined;
  // Se la misura piu' piccola non cambia l'URL, il pattern non ha agganciato
  // niente: meglio nessun srcset che un srcset di quattro URL identiche.
  if (fonte.sostituisci(url, fonte.misure[0]) === url) return undefined;
  return fonte.misure.map((m) => `${fonte.sostituisci(url, m)} ${m}w`).join(", ");
}

// Larghezza reale a cui la copertina viene disegnata, per far scegliere al
// browser la misura giusta. Approssima le superfici esistenti: due colonne su
// telefono, tre su tablet, riga/griglia su desktop.
const COVER_SIZES = "(min-width: 1024px) 260px, (min-width: 640px) 30vw, 45vw";

/**
 * Una copertina si è "assestata": trovata, o accertata inesistente. La
 * schermata di benvenuto conta questi eventi per capire quando la Home ha
 * davvero qualcosa da mostrare, invece di aspettare un tempo fisso.
 */
function segnalaAssestata() {
  try {
    window.dispatchEvent(new CustomEvent("ft:cover-settled"));
  } catch {
    /* noop */
  }
}

/**
 * Copertina di un album. Contenitore ad aspect ratio fisso: la card compare
 * subito, l'immagine (se trovata) arriva dopo, senza layout shift. La
 * risoluzione è sempre lato server (funzione Netlify `cover`): il browser non
 * contatta mai iTunes/MusicBrainz, il modello IA non genera URL.
 *
 * Tre stati distinti, che prima erano confusi in uno solo:
 *  - sto cercando / sto scaricando → skeleton con passaggio di luce
 *  - copertina trovata             → immagine in dissolvenza quando è decodificata
 *  - copertina inesistente         → placeholder tinto col titolo (scelta di design)
 *
 * `coverUrl`: copertina già nota e più precisa di quella generica, è il caso
 * della Collezione, dove l'immagine arriva dalla release Discogs esatta che si
 * possiede. Se c'è, si usa quella e la funzione `cover` non viene chiamata.
 * Ma è un'ipotesi, non una garanzia: se quell'immagine non si carica si passa
 * alla risoluzione normale, invece di arrendersi al segnaposto.
 */
export default function AlbumCover({
  artist,
  title,
  index = 0,
  rounded = true,
  className = "",
  coverUrl = "",
  // Le prime copertine di ogni superficie sono quelle che l'utente sta
  // guardando: partono subito e con priorita' alta. Le altre restano pigre.
  priority = index < 3,
}) {
  // Una copertina salvata e' un'IPOTESI, non una garanzia. `cover_url` della
  // Collezione e' l'immagine della release Discogs che si possiede, e puo'
  // non caricarsi: URL scaduto, immagine rimossa, o l'host che rifiuta il
  // collegamento da un altro dominio. Finche' quel caso cadeva dritto sul
  // segnaposto, un disco con una copertina salvata rotta restava senza
  // copertina PER SEMPRE, mentre lo stesso disco senza niente salvato la
  // trovava: il contrario di quello che ci si aspetta. Memorizzando QUALE
  // url ha fallito (non un booleano) il ripristino e' automatico se il prop
  // cambia, senza un effetto di azzeramento che rischia il ciclo.
  const [urlFallita, setUrlFallita] = useState("");
  const urlSalvata = coverUrl && coverUrl !== urlFallita ? coverUrl : "";

  // Stato iniziale già dalla cache: al rimontaggio la copertina è lì subito,
  // senza un fotogramma di skeleton. Inizializzatore pigro — non deve rigirare
  // a ogni render.
  const [src, setSrc] = useState(() => {
    if (coverUrl) return coverUrl;
    const hit = readCover(artist, title);
    return hit ? hit.url : null;
  });
  const [done, setDone] = useState(() => {
    if (coverUrl) return true;
    return readCover(artist, title) !== undefined;
  });
  const [imgLoaded, setImgLoaded] = useState(false);
  const tint = TINTS[index % TINTS.length];

  useEffect(() => {
    setImgLoaded(false);
    if (urlSalvata) {
      setSrc(urlSalvata);
      setDone(true);
      segnalaAssestata();
      return;
    }
    if (!artist || !title) {
      setSrc(null);
      setDone(true);
      segnalaAssestata();
      return;
    }

    // Già risolta prima in questa sessione: niente richiesta, niente attesa
    // scaglionata. È questo che impedisce alla Home di ricaricarsi da capo
    // ogni volta che ci si torna.
    const cached = readCover(artist, title);
    if (cached !== undefined) {
      setSrc(cached.url);
      setDone(true);
      segnalaAssestata();
      return;
    }

    setSrc(null);
    setDone(false);

    let alive = true;
    const ctrl = new AbortController();
    // Scaglionamento SOLO per le copertine fuori schermo: evita di sparare
    // tutte le richieste insieme senza che nessuno stia aspettando quelle
    // immagini. Le prime no — ritardare di 350ms per indice una copertina che
    // e' gia' sotto gli occhi voleva dire far aspettare piu' di un secondo la
    // quarta card. Era questo, non il lazy loading, a far sembrare lente le
    // copertine.
    //
    // Il `% SCAGLIONI` non e' un dettaglio: senza, il ritardo cresce con la
    // POSIZIONE nella lista, e una superficie lunga diventa inservibile. In
    // Libreria → Preferiti l'indice arrivava crudo da `filtered.map`, quindi
    // con 30 salvati l'ultima copertina partiva dopo 10,5 secondi e con 60
    // dopo 21. Il sintomo segnalato era esatto: "le cover non si caricano
    // finche' non riclicco su Preferiti" — al secondo montaggio `readCover`
    // le ha gia' in cache e compaiono subito.
    // Il tetto sta QUI e non nei chiamanti apposta: `CollectionApp` se lo era
    // scritto a mano (`n % 8`), `LibraryApp` se l'era dimenticato, e un difetto
    // che dipende da chi passa il prop si ripresenta al prossimo elenco.
    const delay = setTimeout(() => {
      const url = `/.netlify/functions/cover?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`;
      fetch(url, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive) return;
          const found = (d && d.cover_url) || null;
          if (found) setSrc(found);
          writeCover(artist, title, found); // si memorizza anche il "non esiste"
          setDone(true);
          segnalaAssestata();
        })
        .catch(() => {
          // nessuna copertina (o richiesta annullata): resta il placeholder.
          // Non si scrive in cache: una richiesta annullata dallo smontaggio
          // non è una risposta, e memorizzarla brucerebbe la copertina.
          if (alive) {
            setDone(true);
            segnalaAssestata();
          }
        });
    }, priority ? 0 : (index % SCAGLIONI) * 350);

    return () => {
      alive = false;
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [artist, title, index, urlSalvata, priority]);

  const noCover = done && !src;
  const waiting = !done || (src && !imgLoaded);

  return (
    <div
      className={`relative aspect-square overflow-hidden ${rounded ? "rounded" : ""} ${
        noCover ? `bg-cover-lines ${tint}` : "bg-paper-deep"
      } ${className}`}
      style={{ "--sk-delay": `${(index % 5) * 0.14}s` }}
    >
      {waiting && <span aria-hidden="true" className="skeleton absolute inset-0" />}

      {src && (
        <img
          src={src}
          srcSet={coverSrcSet(src)}
          sizes={coverSrcSet(src) ? COVER_SIZES : undefined}
          alt={`Copertina di ${title}, ${artist}`}
          loading={priority ? "eager" : "lazy"}
          fetchpriority={priority ? "high" : undefined}
          decoding="async"
          onLoad={() => setImgLoaded(true)}
          onError={() => {
            // Se a rompersi e' la copertina salvata, non e' finita: si prova
            // la risoluzione normale, la stessa che farebbe un album che non
            // ne ha una. Marcare l'url fa ripartire l'effetto dal ramo
            // giusto, senza altro stato.
            if (urlSalvata && src === urlSalvata) {
              setUrlFallita(urlSalvata);
              return;
            }
            setSrc(null);
            setImgLoaded(false);
            setDone(true);
          }}
          className={`absolute inset-0 w-full h-full object-cover ${
            imgLoaded ? "ft-img-in" : "opacity-0"
          }`}
        />
      )}

      {noCover && (
        <span className="absolute inset-0 flex items-center justify-center px-3 text-center font-mono text-[10px] uppercase tracking-meta text-accent-ink/75 leading-relaxed">
          {title}
        </span>
      )}
    </div>
  );
}
