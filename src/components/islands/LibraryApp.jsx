import { useMemo, useState } from "react";
import { removeFavorite, distinctValues } from "../../lib/library";
import { useAuth } from "../../hooks/useAuth";
import { useFavorites } from "../../hooks/useFavorites";
import MediaCard from "./MediaCard";
import LibrarySearchAdd from "./LibrarySearchAdd";

/** Attesa dei preferiti: stessa griglia e stesse proporzioni dei dischi veri. */
function FavoritesSkeleton() {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6"
      aria-live="polite"
      aria-busy="true"
      aria-label="Carico i preferiti"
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

/**
 * Tab "Preferiti" della Libreria. I dati vengono dall'account (tabella
 * `favorites` via lo store in lib/library.js), non più da localStorage:
 * quando l'utente esce, lo store si svuota e questa vista si svuota con lui,
 * senza dover ascoltare il logout qui dentro.
 */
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

  if (!configured) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
        <p className="text-ink font-semibold">Preferiti non disponibili</p>
        <p className="text-sm text-ink-muted mt-1.5">
          Su questa installazione manca la connessione all'account, quindi non
          c'è dove salvare i dischi.
        </p>
      </div>
    );
  }

  if (authLoading || loading) return <FavoritesSkeleton />;

  // Sloggato: nessuna card, nemmeno quelle di un momento fa. I preferiti sono
  // dell'account, e uscendo devono sparire dalla vista all'istante.
  if (!user) {
    return (
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
        <p className="text-ink font-semibold">I tuoi preferiti sono nell'account</p>
        <p className="text-sm text-ink-muted mt-1.5">
          Accedi per vedere i dischi che hai salvato e per salvarne di nuovi.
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
      <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
        <p className="text-ink font-semibold">Non riesco a caricare i preferiti</p>
        <p className="text-sm text-ink-muted mt-1.5">{error}</p>
      </div>
    );
  }

  if (albums.length === 0) {
    return (
      <div>
        <LibrarySearchAdd />
        <div className="rounded bg-paper-card px-6 py-12 text-center max-w-prose">
          <p className="text-ink font-semibold">Non hai ancora salvato nessun disco</p>
          <p className="text-sm text-ink-muted mt-1.5">
            Cerca un album qui sopra per aggiungerlo, oppure scoprine di nuovi.
          </p>
          <a
            href="/scopri"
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
          Non sai cosa ascoltare? Fai scegliere un disco tra i tuoi salvati, per atmosfera.
        </p>
        <a
          href="/scopri?source=favorites"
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
          <MediaCard
            key={album.id}
            album={album}
            subtitle={album.artist}
            coverIndex={i}
            coverUrl={album.coverUrl || ""}
            onRemove={handleRemove}
            removeLabel={`Togli ${album.title} dai preferiti`}
          />
        ))}
      </div>
    </div>
  );
}
