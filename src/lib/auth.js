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

// --- Registro diagnostico (temporaneo) ---------------------------------
// Serve a chiudere con un fatto il problema "ogni tanto risulto sloggato
// senza aver fatto niente": annota ogni cambio di stato della sessione, con
// l'origin (Netlify e Vercel sono due domini, e la sessione vive nel
// localStorage di UNO solo) e la scadenza del token. Si rilegge dalla
// console con `__ftAuthLog()`. Da togliere quando il punto è risolto.

const LOG_KEY = "fuoritraccia_auth_log";
const LOG_MAX = 30;

function logAuth(event, session) {
  try {
    const raw = sessionStorage.getItem(LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    list.push({
      t: new Date().toISOString(),
      event,
      session: Boolean(session),
      expires: session?.expires_at
        ? new Date(session.expires_at * 1000).toISOString()
        : null,
      origin: window.location.origin,
    });
    sessionStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
  } catch {
    /* storage bloccato: il registro è un di più, non un requisito */
  }
}

if (typeof window !== "undefined") {
  window.__ftAuthLog = () => {
    try {
      return JSON.parse(sessionStorage.getItem(LOG_KEY) || "[]");
    } catch {
      return [];
    }
  };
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
    logAuth("getSession", data.session);
    setState({
      session: data.session,
      user: data.session?.user ?? null,
      loading: false,
    });
  });

  supabase.auth.onAuthStateChange((event, session) => {
    logAuth(event, session);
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
 * Esegue `run` SOLO se l'utente è loggato. Altrimenti memorizza l'intento e
 * chiede il login emettendo l'evento `ft:auth-required`, che AuthBridge
 * intercetta per aprire il modale.
 *
 * Nessuna scorciatoia anonima: prima, con Supabase non configurato, `run`
 * partiva lo stesso e il salvataggio finiva in localStorage. Adesso i
 * preferiti stanno sull'account e basta, quindi senza account non si salva —
 * chi chiama deve mostrare il pulsante disabilitato quando `canSave()` è
 * false, invece di aprire un modale di login che non porta da nessuna parte.
 *
 * @param {{ type: string, payload?: any, run?: () => void }} action
 * @returns {boolean} true se `run` è stato eseguito
 */
export function requireAuth({ type, payload, run }) {
  if (!isSupabaseConfigured) return false;
  if (state.loading) return false; // sessione ancora in recupero: non decidere adesso
  if (state.user) {
    run?.();
    return true;
  }
  setPendingAction({ type, payload });
  window.dispatchEvent(new CustomEvent("ft:auth-required"));
  return false;
}

/** true se su questa installazione il salvataggio è possibile del tutto. */
export function canSave() {
  return isSupabaseConfigured;
}
