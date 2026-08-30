const STORAGE_KEY = "fuoritraccia_library";
export const LIBRARY_UNLOCK_THRESHOLD = 50;

function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function albumId(artist, title) {
  return `${slugify(artist)}--${slugify(title)}`;
}

export function getLibrary() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.albums) ? parsed.albums : [];
  } catch {
    return [];
  }
}

function persist(albums) {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, albums })
  );
}

export function isSaved(artist, title) {
  const id = albumId(artist, title);
  return getLibrary().some((a) => a.id === id);
}

export function saveAlbum(album) {
  const id = albumId(album.artist, album.title);
  const current = getLibrary();
  if (current.some((a) => a.id === id)) return current;
  const next = [
    ...current,
    {
      id,
      artist: album.artist,
      title: album.title,
      genre: album.genre || "",
      year: album.year || "",
      description: album.description || "",
      savedAt: new Date().toISOString(),
    },
  ];
  persist(next);
  return next;
}

export function removeAlbum(artist, title) {
  const id = albumId(artist, title);
  const next = getLibrary().filter((a) => a.id !== id);
  persist(next);
  return next;
}

export function libraryStats(albums) {
  const total = albums.length;
  const unlocked = total >= LIBRARY_UNLOCK_THRESHOLD;
  return { total, unlocked, remaining: Math.max(0, LIBRARY_UNLOCK_THRESHOLD - total) };
}

export function distinctValues(albums, key) {
  return [...new Set(albums.map((a) => a[key]).filter(Boolean))].sort();
}
