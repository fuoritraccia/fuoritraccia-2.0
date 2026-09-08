import { useState, useEffect } from "react";

const TINTS = ["bg-cover-rust", "bg-cover-pine", "bg-cover-plum"];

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
 */
export default function AlbumCover({ artist, title, index = 0, rounded = true, className = "" }) {
  const [src, setSrc] = useState(null);
  const [done, setDone] = useState(false); // la ricerca della copertina è finita
  const [imgLoaded, setImgLoaded] = useState(false);
  const tint = TINTS[index % TINTS.length];

  useEffect(() => {
    setSrc(null);
    setImgLoaded(false);
    if (!artist || !title) {
      setDone(true);
      return;
    }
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
          if (d && d.cover_url) setSrc(d.cover_url);
          setDone(true);
        })
        .catch(() => {
          // nessuna copertina (o richiesta annullata): resta il placeholder
          if (alive) setDone(true);
        });
    }, index * 350);

    return () => {
      alive = false;
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [artist, title, index]);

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
