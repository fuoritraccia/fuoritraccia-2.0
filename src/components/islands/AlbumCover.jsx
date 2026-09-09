import { useState, useEffect } from "react";
import { readCover, writeCover } from "../../lib/coverCache";

const TINTS = ["bg-cover-rust", "bg-cover-pine", "bg-cover-plum"];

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
 * `coverUrl`: copertina già nota e più precisa di quella generica — è il caso
 * della Collezione, dove l'immagine arriva dalla release Discogs esatta che si
 * possiede. Se c'è, si usa quella e la funzione `cover` non viene chiamata.
 */
export default function AlbumCover({ artist, title, index = 0, rounded = true, className = "", coverUrl = "" }) {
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
    if (coverUrl) {
      setSrc(coverUrl);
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
    // scaglionamento: evita 3 richieste simultanee (e i burst verso MusicBrainz)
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
    }, index * 350);

    return () => {
      alive = false;
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [artist, title, index, coverUrl]);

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
          alt={`Copertina di ${title} — ${artist}`}
          loading="lazy"
          decoding="async"
          onLoad={() => setImgLoaded(true)}
          onError={() => {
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
        <span className="absolute inset-0 flex items-center justify-center px-3 text-center font-mono text-[10px] uppercase tracking-meta text-paper/75 leading-relaxed">
          {title}
        </span>
      )}
    </div>
  );
}
