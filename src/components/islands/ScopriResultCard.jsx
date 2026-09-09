import AlbumCover from "./AlbumCover";
import { openAlbum } from "./MediaCard";

/**
 * Card risultato dentro /scopri: copertina grande e tutte della stessa
 * dimensione — la griglia le mette a tre in riga da `sm` in su, una sotto
 * l'altra su mobile. Nessuna card "principale" più grossa delle altre: sono
 * tre proposte pari.
 *
 * Anno e genere sono una riga di dati catalogo sotto la copertina, in
 * `font-mono` come ovunque nel sito, non una fascetta stampata sopra
 * l'immagine: la copertina resta la copertina.
 *
 * Tap → stesso overlay di dettaglio di sempre (`ft:open-album`).
 */
export default function ScopriResultCard({ album, index = 0 }) {
  const meta = [album.genre, album.year].filter(Boolean).join(" · ");

  return (
    <div
      className="group cursor-pointer"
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
      <div className="card card-interactive overflow-hidden">
        <AlbumCover artist={album.artist} title={album.title} index={index} rounded={false} />
      </div>

      <div className="mt-3.5">
        {meta && (
          <p className="font-mono text-[11px] uppercase tracking-meta text-accent-text">{meta}</p>
        )}
        <p className="text-[19px] font-bold leading-tight text-ink mt-1 [text-wrap:balance]">
          {album.title}
        </p>
        <p className="text-[14px] text-ink-secondary mt-0.5">{album.artist}</p>
        {album.description && (
          <p className="text-[14px] leading-relaxed text-ink-body mt-2">{album.description}</p>
        )}
      </div>
    </div>
  );
}
