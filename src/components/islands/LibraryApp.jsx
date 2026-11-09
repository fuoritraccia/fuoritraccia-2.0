import { useMemo, useState } from "react";
import { removeFavorite, distinctValues } from "../../lib/library";
import { addItem } from "../../lib/collection";
import { useAuth } from "../../hooks/useAuth";
import { useFavorites } from "../../hooks/useFavorites";
import MediaCard from "./MediaCard";
import LibrarySearchAdd from "./LibrarySearchAdd";

function FavoritesSkeleton() {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6"
      aria-live="polite"
      aria-busy="true"
      aria-label="Carico i salvati"
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} style={{ "--sk-delay": `${(i % 4) * 0.14}s` }}>
          <div className="skeleton aspect-square w-full rounded" />
          <div className="skeleton h-3.5 w-3/4 rounded-pill mt-2.5" />
          <div className="skeleton h-3 w-1/2 rounded-pill mt-2" />
        </div>
      ))}
    </div>
  );
}

export default function LibraryApp() {
  const { user, loading: authLoading, configured } = useAuth();
  const { items: albums, loading, error } = useFavorites();
  const [genreFilter, setGenreFilter] = useState("");
  const [artistFilter, setArtistFilter] = useState("");
  const [removeError, setRemoveError] = useState("");

  const genres = useMemo(() => distinctValues(albums, "genre"), [albums]);
  const artists = useMemo(() => distinctValues(albums, "artist"), [albums]);

  const filtered = albums
    .filter((a) => !genreFilter || a.genre === genreFilter)
    .filter((a) => !artistFilter || a.artist === artistFilter)
    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));

  async function handleRemove(album) {
    setRemoveError("");
    try {
      await removeFavorite(album.artist, album.title);
    } catch (err) {
      setRemoveError(err?.message || "Non sono riuscito a togliere il disco.");
    }
  }

  async function promoteToFormat(album, targetFormat) {
    setRemoveError("");
    try {
      const newItem = {
        artist: album.artist,
        title: album.title,
        genre: album.genre,
        original_year: album.year, // salviamo l'anno, non abbiamo edition_year qui
        cover_url: album.coverUrl,
        format: targetFormat,
        status: "Wishlist",
        notes: "Aggiunto dai Salvati",
      };
      
      await addItem(newItem);
      alert(`"${album.title}" è stato aggiunto alla tua Wishlist in ${targetFormat.toUpperCase()}!`);
    } catch (err) {
      setRemoveError(err?.message || "Impossibile aggiungere il disco nel nuovo formato.");
    }
  }

  if (!configured) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
        <p className="text-ink font-semibold">Salvati non disponibili</p>
        <p className="text-sm text-ink-muted mt-1.5">
          Manca la connessione all'account per salvataggi remoti.
        </p>
      </div>
    );
  }

  if (authLoading || loading) return <FavoritesSkeleton />;

  if (!user) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
        <p className="text-ink font-semibold">I tuoi salvati sono nell'account</p>
        <p className="text-sm text-ink-muted mt-1.5">
          Accedi per consultare i dischi scoperti dall'app.
        </p>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("ft:auth-required"))}
          className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
        >
          Accedi
        </button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
        <p className="text-ink font-semibold">Errore caricamento salvati</p>
        <p className="text-sm text-ink-muted mt-1.5">{error}</p>
      </div>
    );
  }

  if (albums.length === 0) {
    return (
      <div>
        <LibrarySearchAdd />
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose mx-auto">
          <p className="text-ink font-semibold">Non hai ancora salvato nessun disco</p>
          <p className="text-sm text-ink-muted mt-1.5">
            Cerca un album per aggiungerlo, oppure scoprine di nuovi dalle atmosfere.
          </p>
          <a
            href="/"
            className="tap inline-block mt-4 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2"
          >
            Vai a Scopri
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <LibrarySearchAdd />

      <div className="rounded bg-paper-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <p className="text-sm text-ink-body max-w-prose">
          Fai scegliere all'app un disco tra i tuoi salvati, in base al tuo stato d'animo.
        </p>
        <a
          href="/?source=favorites"
          className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 py-2.5 shrink-0 text-center"
        >
          Scegli per me
        </a>
      </div>

      <div className="flex gap-2 flex-wrap mb-5">
        <select
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-base px-3 py-1 focus:outline-none"
        >
          <option value="">Tutti i generi</option>
          {genres.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select
          value={artistFilter}
          onChange={(e) => setArtistFilter(e.target.value)}
          className="rounded-pill bg-paper-sunk text-base px-3 py-1 focus:outline-none"
        >
          <option value="">Tutti gli artisti</option>
          {artists.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      {removeError && <p className="text-sm text-accent-text mb-4">{removeError}</p>}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
        {filtered.map((album, i) => (
          <div key={album.id} className="relative group">
            <MediaCard
              album={album}
              subtitle={album.artist}
              coverIndex={i}
              coverUrl={album.coverUrl || ""}
              onRemove={handleRemove}
              removeLabel={`Togli ${album.title} dai salvati`}
            />
            <div className="mt-1.5 flex gap-1 justify-end text-[11px] text-ink-muted">
              <span className="opacity-70">Aggiungi a:</span>
              <button onClick={() => promoteToFormat(album, "vinile")} className="hover:text-accent-text font-semibold underline">
                + Vinile
              </button>
              <button onClick={() => promoteToFormat(album, "cd")} className="hover:text-accent-text font-semibold underline">
                + CD
              </button>
              <button onClick={() => promoteToFormat(album, "mp3")} className="hover:text-accent-text font-semibold underline">
                + MP3
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
