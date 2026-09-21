import AlbumCover from "./AlbumCover";
import { openAlbum } from "./MediaCard";

/**
 * Card risultato dentro /scopri — formato compatto: copertina piccola a
 * sinistra, testo a destra (2026-09-21, era cover grande sopra e testo
 * sotto). Un tap apre comunque l'overlay di dettaglio: con l'interazione
 * a un solo gesto, la copertina enorme non ripagava lo scroll che
 * costava — soprattutto con tre risultati uno sotto l'altro su mobile.
 * Tutte della stessa dimensione, in riga verticale una sotto l'altra a
 * ogni larghezza (non più tre in griglia da `sm` in su): una riga
 * orizzontale stretta in una colonna di griglia sarebbe stata schiacciata.
 * Nessuna card "principale" più grossa delle altre.
 *
 * L'intera riga è ora la card (`.card` + `.ft-carta`, stesso trattamento
 * di `MediaCard`), non solo la copertina come nel formato precedente: col
 * testo accanto e non sotto, la superficie deve avvolgere anche lui.
 */
export default function ScopriResultCard({ album, index = 0 }) {
  const meta = [album.genre, album.year].filter(Boolean).join(" · ");

  return (
    <div
      className="group flex items-start gap-4 card card-interactive ft-carta cursor-pointer p-3"
      role="button"
      tabIndex={0}
      onClick={() => openAlbum(album)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openAlbum(album);
        }
      }}
    >
      <AlbumCover
        artist={album.artist}
        title={album.title}
        index={index}
        className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
      />

      <div className="min-w-0 flex-1 pt-0.5">
        {meta && (
          <p className="font-mono text-[11px] uppercase tracking-meta text-accent-text">{meta}</p>
        )}
        <p className="text-[16px] font-bold leading-tight text-ink mt-0.5 [text-wrap:balance]">
          {album.title}
        </p>
        <p className="text-[13px] text-ink-secondary mt-0.5">{album.artist}</p>
        {album.description && (
          <p className="text-[13px] leading-relaxed text-ink-body mt-1.5 line-clamp-2">
            {album.description}
          </p>
        )}
      </div>
    </div>
  );
}
