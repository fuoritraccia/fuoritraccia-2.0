import AlbumChatThread from "./AlbumChatThread";

/**
 * Modale di chat sull'album. Usata da LibraryApp (e in passato dalle card di
 * /scopri, che ora hanno la chat inline nel pannello "i"). Il motore di chat
 * è condiviso in AlbumChatThread.
 */
export default function AlbumChat({ album, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4">
      <div className="glass w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <div>
            <p className="text-xs text-zinc-500 font-mono uppercase">{album.artist}</p>
            <p className="font-semibold">{album.title}</p>
          </div>
          <button onClick={onClose} className="p-2 text-zinc-400 hover:text-zinc-100" aria-label="Chiudi">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <AlbumChatThread
          album={album}
          variant="modal"
          greeting={`Ciao! Dimmi pure, di cosa vorresti parlare riguardo a "${album.title}" di ${album.artist}?`}
        />
      </div>
    </div>
  );
}
