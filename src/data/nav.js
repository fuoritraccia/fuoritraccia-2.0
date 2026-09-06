// Voci di navigazione principali, condivise da bottom nav (mobile) e sidebar
// (desktop). `match` è il prefisso di pathname che rende attiva la voce.
export const NAV_LINKS = [
  { href: "/", label: "Home", match: "/", icon: "home" },
  { href: "/scopri", label: "Scopri", match: "/scopri", icon: "compass" },
  { href: "/libreria", label: "Libreria", match: "/libreria", icon: "library" },
  { href: "/profilo", label: "Profilo", match: "/profilo", icon: "user" },
];

/** Voce attiva per un dato pathname. */
export function isNavActive(link, pathname) {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  if (link.match === "/") return path === "/";
  return path === link.match || path.startsWith(link.match + "/");
}
