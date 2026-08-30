import { createClient } from "@supabase/supabase-js";

// Le chiavi sono pubbliche per design (la anon key è protetta lato Supabase da RLS),
// quindi possono essere inlinate nel bundle client con il prefisso PUBLIC_ di Astro.
const env = import.meta.env || {};
const url = env.PUBLIC_SUPABASE_URL;
const anonKey = env.PUBLIC_SUPABASE_ANON_KEY;

/**
 * true solo se entrambe le env var sono presenti. Quando è false il sito
 * funziona esattamente come prima: nessun login, nessuna barriera.
 */
export const isSupabaseConfigured = Boolean(url && anonKey);

function makeClient() {
  if (!isSupabaseConfigured) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
}

// Singleton condiviso: nella stessa pagina più isole React importano questo
// modulo e devono usare LO STESSO client (stesso listener onAuthStateChange,
// stessa sessione). Lo ancoriamo a globalThis per sopravvivere anche a un
// eventuale doppio bundling.
const g = typeof globalThis !== "undefined" ? globalThis : {};
export const supabase = g.__ft_supabase || makeClient();
if (supabase && !g.__ft_supabase) g.__ft_supabase = supabase;
