// Voci di navigazione principali, condivise da bottom nav (mobile) e sidebar
// (desktop). `match` è il prefisso di pathname che rende attiva la voce.
//
// Tre voci, non quattro: al Profilo si arriva dall'avatar in alto (Header su
// mobile, fondo della SideNav su desktop), non dalla barra.
//
// `raised: true` = voce sollevata: nella bottom nav diventa un disco accent che
// sfonda il bordo superiore della barra, perché non porta a una pagina di
// contenuto ma avvia la scoperta. Nella sidebar è ignorato (in una colonna
// verticale un disco in rilievo non vuol dire niente).
export const NAV_LINKS = [
  { href: "/", label: "Home", match: "/", icon: "home" },
  { href: "/scopri", label: "Scopri", match: "/scopri", icon: "compass", raised: true },
  { href: "/libreria", label: "Libreria", match: "/libreria", icon: "library" },
];

/** Voce attiva per un dato pathname. */
export function isNavActive(link, pathname) {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  if (link.match === "/") return path === "/";
  return path === link.match || path.startsWith(link.match + "/");
}
