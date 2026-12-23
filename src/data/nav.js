// Voci di navigazione principali, condivise da bottom nav (mobile) e sidebar
// (desktop). `match` è il prefisso di pathname che rende attiva la voce.
//
// Quattro voci: Home, Scopri (diventerà "Chiedi"), Esplora, Catalogo. Al Profilo si
// arriva dall'avatar in alto (Header su mobile, fondo della SideNav su desktop), non dalla barra.
//
// `raised: true` = voce sollevata: nella bottom nav diventa un disco accent che
// sfonda il bordo superiore della barra, perché non porta a una pagina di
// contenuto ma avvia la scoperta. Nella sidebar è ignorato (in una colonna
// verticale un disco in rilievo non vuol dire niente).
// Scopri sta su "/" (è la pagina d'atterraggio) e la Home su "/home": è il
// contrario di com'era fino al 2026-09-16. L'ORDINE però non è cambiato —
// Home, Scopri, Libreria — e non per inerzia: nella bottom nav la voce
// `raised` è il disco accent che sfonda il bordo, e un disco sollevato ha
// senso al centro, non in testa. Sposta anche l'ordine chi decide di spostarlo
// per un motivo suo, sapendo che tocca due cose insieme: la posizione del
// disco e il verso della transizione di pagina (FT_NAV in BaseLayout, che
// copia questo elenco a mano).
export const NAV_LINKS = [
  { href: "/home", label: "Home", match: "/home", icon: "home" },
  { href: "/", label: "Scopri", match: "/", icon: "compass", raised: true },
  { href: "/esplora", label: "Esplora", match: "/esplora", icon: "search" },
  { href: "/libreria", label: "Catalogo", match: "/libreria", icon: "library" },
];

/** Voce attiva per un dato pathname. */
export function isNavActive(link, pathname) {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  if (link.match === "/") return path === "/";
  return path === link.match || path.startsWith(link.match + "/");
}
