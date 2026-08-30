import { supabase, isSupabaseConfigured } from "./supabase";

const PENDING_KEY = "fuoritraccia_pending_action";
const PENDING_TTL_MS = 10 * 60 * 1000; // 10 minuti

// --- Store di auth (vanilla, condiviso da tutte le isole React) ---

let state = {
  user: null,
  session: null,
  // "loading" solo se c'è davvero una sessione da recuperare
  loading: isSupabaseConfigured,
  configured: isSupabaseConfigured,
};

const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getAuthState() {
  return state;
}

export function subscribeAuth(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let initialized = false;
function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  if (!isSupabaseConfigured) {
    setState({ loading: false });
    return;
  }

  supabase.auth.getSession().then(({ data }) => {
    setState({
      session: data.session,
      user: data.session?.user ?? null,
      loading: false,
    });
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    setState({
      session,
      user: session?.user ?? null,
      loading: false,
    });
  });
}
init();

// --- Azioni di login/logout ---

async function signInWithProvider(provider) {
  if (!isSupabaseConfigured) return;
  // redirectTo riporta l'utente sulla pagina esatta da cui è partito.
  // L'URL (senza hash) deve essere in "Redirect URLs" nel dashboard Supabase.
  const redirectTo = window.location.href.split("#")[0];
  await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
}

export const signInWithGoogle = () => signInWithProvider("google");

export async function signOut() {
  if (!isSupabaseConfigured) return;
  await supabase.auth.signOut();
}

// --- Azione in sospeso: ripresa automatica dopo il redirect OAuth ---
// L'OAuth di Supabase fa un redirect full-page, quindi lo stato React va perso.
// Serializziamo l'intento in localStorage e lo rieseguiamo (da AuthBridge) al ritorno.

export function setPendingAction(action) {
  try {
    localStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ ...action, ts: Date.now() })
    );
  } catch {
    /* storage non disponibile: pazienza */
  }
}

export function consumePendingAction() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    localStorage.removeItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.ts || Date.now() - parsed.ts > PENDING_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Esegue `run` se l'utente è già loggato (o se Supabase non è configurato:
 * nessuna barriera). Altrimenti memorizza l'intento e chiede il login
 * emettendo l'evento `ft:auth-required`, che AuthBridge intercetta per
 * aprire il modale.
 *
 * @param {{ type: string, payload?: any, run?: () => void }} action
 */
export function requireAuth({ type, payload, run }) {
  if (!isSupabaseConfigured || state.user) {
    run?.();
    return;
  }
  setPendingAction({ type, payload });
  window.dispatchEvent(new CustomEvent("ft:auth-required"));
}
