import AlbumCover from "./AlbumCover";

/** Apre l'overlay di dettaglio per un album (ascoltato ovunque da AlbumDetailOverlay). */
export function openAlbum(album) {
  window.dispatchEvent(new CustomEvent("ft:open-album", { detail: { album } }));
}

/**
 * Card image-forward: copertina grande, titolo, sottotitolo breve. Tap → overlay
 * di dettaglio. Nessun bordo, nessuna ombra a riposo — solo il lift su hover.
 *
 * width: "auto" (riempie la cella di una griglia) | classe Tailwind per le righe
 * orizzontali (es. "w-40 sm:w-44").
 * featured: card "principale" — mostra anche la descrizione, titolo più grande.
 * coverUrl: copertina già nota (Collezione: l'immagine della release posseduta).
 * meta: riga di dati catalogo sotto il sottotitolo (anno · formato · genere…).
 * onEdit / onRemove: azioni in alto a destra, visibili su hover/focus.
 */
export default function MediaCard({
  album,
  subtitle,
  coverIndex = 0,
  width = "auto",
  featured = false,
  coverUrl = "",
  meta,
  onEdit,
  onRemove,
  removeLabel,
}) {
  const sub = subtitle ?? album.artist;
  const actionBtn =
    "w-8 h-8 rounded-full bg-paper/90 text-ink-muted flex items-center justify-center transition";

  return (
    <div
      /* `ft-carta`: superficie piena, filetto d'inchiostro e grana di stampa
         (vedi global.css). Non è vetro, e non lo è più nemmeno nelle tile: su
         una card ferma il blur non sfoca niente. Vale ovunque compaia la card
         — Home, Libreria, Collezione — perché due superfici diverse per lo
         stesso oggetto in due pagine è l'incoerenza da evitare. */
      className={`group relative card card-interactive cursor-pointer ft-carta ${
        featured ? "p-3 sm:p-2" : "p-2"
      } ${width === "auto" ? "w-full" : width}`}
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
      {featured ? (
        // Mobile: card orizzontale editoriale ("la scelta top"). Desktop: torna
        // a essere una card verticale normale.
        <div className="flex gap-4 sm:flex-col sm:gap-0">
          <div className="w-32 sm:w-full shrink-0">
            <AlbumCover artist={album.artist} title={album.title} index={coverIndex} coverUrl={coverUrl} />
          </div>
          <div className="min-w-0 flex-1 self-center sm:self-auto sm:px-1 sm:pt-2.5">
            <p className="sm:hidden text-[11px] font-mono uppercase tracking-meta text-accent-text">
              La scelta principale
            </p>
            <p className="text-[18px] sm:text-card-title font-bold sm:font-semibold text-ink leading-tight mt-1 sm:mt-0 sm:truncate">
              {album.title}
            </p>
            <p className="text-[14px] sm:text-[13px] text-ink-muted mt-0.5 sm:truncate">{sub}</p>
            {album.description && (
              <p className="sm:hidden text-[13px] text-ink-body leading-snug mt-2 line-clamp-3">
                {album.description}
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
          <AlbumCover artist={album.artist} title={album.title} index={coverIndex} coverUrl={coverUrl} />
          <div className="px-1 pt-2.5 pb-1">
            <p className="text-card-title text-ink truncate">{album.title}</p>
            {sub && <p className="text-[13px] text-ink-muted truncate mt-0.5">{sub}</p>}
            {meta && (
              <p className="text-[11px] font-mono text-ink-muted truncate mt-1">{meta}</p>
            )}
          </div>
        </>
      )}

      {(onEdit || onRemove) && (
        <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(album);
              }}
              aria-label={`Modifica ${album.title}`}
              className={`${actionBtn} hover:text-ink`}
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(album);
              }}
              aria-label={removeLabel || `Togli ${album.title}`}
              className={`${actionBtn} hover:text-accent-text`}
            >
              <span aria-hidden="true" className="text-lg leading-none">×</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
