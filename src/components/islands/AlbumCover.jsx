import { useState, useEffect } from "react";

const TINTS = ["bg-cover-rust", "bg-cover-pine", "bg-cover-plum"];

/**
 * Copertina di un album. Contenitore ad aspect ratio fisso: la card compare
 * subito col placeholder, l'immagine (se trovata) arriva dopo, senza layout
 * shift. La risoluzione è sempre lato server (funzione Netlify `cover`): il
 * browser non contatta mai iTunes/MusicBrainz, il modello IA non genera URL.
 */
export default function AlbumCover({ artist, title, index = 0, rounded = true, className = "" }) {
  const [src, setSrc] = useState(null);
  const tint = TINTS[index % TINTS.length];

  useEffect(() => {
    if (!artist || !title) return;
    let alive = true;
    const ctrl = new AbortController();
    // scaglionamento: evita 3 richieste simultanee (e i burst verso MusicBrainz)
    const delay = setTimeout(() => {
      const url = `/.netlify/functions/cover?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`;
      fetch(url, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (alive && d && d.cover_url) setSrc(d.cover_url);
        })
        .catch(() => {
          /* nessuna copertina: resta il placeholder */
        });
    }, index * 350);

    return () => {
      alive = false;
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [artist, title, index]);

  return (
    <div
      className={`relative aspect-square overflow-hidden ${rounded ? "rounded" : ""} ${
        src ? "bg-paper-deep" : `bg-cover-lines ${tint}`
      } ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={`Copertina di ${title} — ${artist}`}
          loading="lazy"
          decoding="async"
          onError={() => setSrc(null)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center px-3 text-center font-mono text-[10px] uppercase tracking-meta text-paper/75 leading-relaxed">
          {title}
        </span>
      )}
    </div>
  );
}
