import AlbumCover from "./AlbumCover";
import { openAlbum } from "./MediaCard";

/**
 * Card risultato della modalità immersiva di /scopri: impilate verticalmente,
 * copertina grande, fascetta obi protagonista — non la griglia/card compatta
 * della Home (`MediaCard`, invariata, resta lì). Tap → stesso overlay di
 * dettaglio di sempre (`ft:open-album`, via `openAlbum`).
 *
 * `top`: la prima card della terna — copertina ancora più grande, com'era
 * "la scelta principale" nella griglia di prima.
 */
export default function ScopriResultCard({ album, index = 0, top = false }) {
  const badge = [album.genre, album.year].filter(Boolean).join(" · ");

  return (
    <div
      className="group relative cursor-pointer"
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
      <div
        className={`relative mx-auto rounded overflow-hidden transition group-hover:scale-[1.01] ${
          top ? "max-w-md" : "max-w-xs"
        }`}
      >
        <AlbumCover artist={album.artist} title={album.title} index={index} rounded={false} />

        {badge && (
          <div className="ft-obi px-4 py-2 flex items-center justify-center">
            <span className="font-mono text-[11px] uppercase tracking-meta">{badge}</span>
          </div>
        )}
      </div>

      <div className={`mt-4 text-center ${top ? "max-w-md" : "max-w-xs"} mx-auto`}>
        <p className={`text-scopri-ink font-bold [text-wrap:balance] ${top ? "text-2xl" : "text-xl"}`}>
          {album.title}
        </p>
        <p className="text-scopri-ink-muted text-[15px] mt-1">{album.artist}</p>
        {album.description && (
          <p className="text-scopri-ink-muted/90 text-[14px] leading-relaxed mt-2.5">
            {album.description}
          </p>
        )}
      </div>
    </div>
  );
}
