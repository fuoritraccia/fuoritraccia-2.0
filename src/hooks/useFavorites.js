import { useSyncExternalStore } from "react";
import { getFavoritesState, subscribeFavorites } from "../lib/library";

/**
 * Preferiti dell'account, disponibili in qualunque isola React.
 * Restituisce { items, loading, loaded, error }.
 *
 * Gemello di `useAuth`: tutte le isole leggono lo stesso store, quindi un
 * salvataggio (o un logout) fatto in un punto aggiorna ogni superficie che
 * mostra i preferiti — Home, Libreria, overlay di dettaglio.
 */
export function useFavorites() {
  return useSyncExternalStore(subscribeFavorites, getFavoritesState, getFavoritesState);
}
