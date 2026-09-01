import { supabase, isSupabaseConfigured } from "./supabase";
import { getAuthState } from "./auth";

const TABLE = "user_profiles";

function client() {
  if (!isSupabaseConfigured) throw new Error("Supabase non configurato");
  return supabase;
}
function uid() {
  const id = getAuthState().user?.id;
  if (!id) throw new Error("Devi accedere");
  return id;
}

/** Il profilo dell'utente corrente, o null se non esiste ancora. */
export async function getProfile() {
  const { data, error } = await client()
    .from(TABLE)
    .select("*")
    .eq("user_id", uid())
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

/** Verifica che la collezione Discogs esista e sia pubblica, poi salva lo username. */
export async function linkDiscogs(usernameRaw) {
  const username = String(usernameRaw || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._-]{2,60}$/.test(username)) {
    throw new Error("Username non valido.");
  }
  const res = await fetch("/.netlify/functions/discogs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "collection", username, page: 1 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Non riesco a leggere questa collezione.");

  const { data: saved, error } = await client()
    .from(TABLE)
    .upsert(
      { user_id: uid(), discogs_username: username, discogs_linked_at: new Date().toISOString() },
      { onConflict: "user_id" }
    )
    .select()
    .single();
  if (error) throw error;
  return { profile: saved, count: data.pagination?.items ?? null };
}

export async function unlinkDiscogs() {
  const { error } = await client()
    .from(TABLE)
    .upsert({ user_id: uid(), discogs_username: null, discogs_linked_at: null }, { onConflict: "user_id" });
  if (error) throw error;
}
