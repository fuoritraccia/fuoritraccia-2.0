import { supabase, isSupabaseConfigured } from "./supabase";

export async function listItems() {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("collection_items")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function addItem(item) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase non configurato");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Utente non autenticato");

  const row = {
    user_id: user.id,
    artist: item.artist,
    title: item.title,
    genre: item.genre || null,
    original_year: item.original_year ? parseInt(item.original_year, 10) : null,
    cover_url: item.cover_url || null,
    format: item.format || "vinile",
    status: item.status || "In Collezione",
    downloaded: Boolean(item.downloaded),
    notes: item.notes || null,
  };

  const { data, error } = await supabase
    .from("collection_items")
    .insert([row])
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateItem(id, updates) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase non configurato");
  
  const { data, error } = await supabase
    .from("collection_items")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteItem(id) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase non configurato");
  const { error } = await supabase
    .from("collection_items")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

export function decadeOf(year) {
  if (!year) return "";
  const y = parseInt(year, 10);
  if (isNaN(y)) return "";
  const decade = Math.floor(y / 10) * 10;
  return `${decade}s`;
}

export function normalizeFormat(format) {
  if (!format) return "vinile";
  const f = format.toLowerCase();
  if (f.includes("cd")) return "cd";
  if (f.includes("mp3") || f.includes("digital") || f.includes("file")) return "mp3";
  return "vinile";
}
