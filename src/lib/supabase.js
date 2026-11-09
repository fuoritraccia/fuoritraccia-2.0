import { createClient } from "@supabase/supabase-js";

// Le chiavi sono pubbliche per design (la anon key è protetta lato Supabase da RLS),
// quindi possono essere inlinate nel bundle client con il prefisso PUBLIC_ di Astro.
const env = import.meta.env || {};
const url = env.PUBLIC_SUPABASE_URL;
const anonKey = env.PUBLIC_SUPABASE_ANON_KEY;

/**
 * true solo se entrambe le env var sono presenti. Quando è false il sito
 * funziona in modalità offline/demo.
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

// Singleton condiviso ancorato a globalThis per evitare istanze duplicate.
const g = typeof globalThis !== "undefined" ? globalThis : {};
export const supabase = g.__ft_supabase || makeClient();
if (supabase && !g.__ft_supabase) g.__ft_supabase = supabase;
