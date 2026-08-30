import { useSyncExternalStore } from "react";
import { getAuthState, subscribeAuth } from "../lib/auth";

/**
 * Stato utente condiviso, disponibile in qualunque isola React.
 * Restituisce { user, session, loading, configured }.
 *
 * Tutte le isole della pagina leggono lo stesso store: quando l'utente
 * fa login/logout in un punto, ogni isola che usa questo hook si aggiorna.
 */
export function useAuth() {
  return useSyncExternalStore(subscribeAuth, getAuthState, getAuthState);
}
