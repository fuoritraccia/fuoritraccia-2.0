import { useSyncExternalStore } from "react";
import { getLibraryState, subscribeLibrary } from "../lib/collection";

/**
 * Libreria personale (album + copie per formato), disponibile in qualunque
 * isola React. Restituisce { entries, loading, loaded, error }.
 * Gemello di `useFavorites`: tutte le isole leggono la stessa libreria.
 */
export function useLibrary() {
  return useSyncExternalStore(subscribeLibrary, getLibraryState, getLibraryState);
}
