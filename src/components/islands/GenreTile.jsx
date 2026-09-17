const TONE_BG = {
  rust: "bg-genre-rust",
  ochre: "bg-genre-ochre",
  avocado: "bg-genre-avocado",
  teal: "bg-genre-teal",
  plum: "bg-genre-plum",
  brick: "bg-genre-brick",
};
const TONES = Object.keys(TONE_BG);

export function toneForIndex(i) {
  return TONES[i % TONES.length];
}

/**
 * Tile cromatica testo-forte per una categoria (atmosfera o genere). È un link:
 * porta nella ricerca su `/scopri` col mood già impostato. Campitura piena in un
 * colore "invecchiato" + un velo di gradiente (sheen in alto, ombra in basso)
 * che le dà volume senza cambiare il colore. Testo `accent-ink`, nessuna icona.
 *
 * Layout: titolo ancorato in alto, sottotitolo ancorato in basso (2 righe fisse)
 * → i titoli restano tutti alla stessa altezza a prescindere dalla descrizione.
 *
 * bg: `bgClass` (classe Tailwind esplicita dai dati) oppure `tone` (palette generi).
 *
 * La superficie è `.ft-carta-tinta` (global.css): campitura del proprio
 * colore, il gradiente di volume di sempre e la grana della stampa. Per un
 * po' è stata vetro tinto, con un prop `glass` per accenderlo solo dove
 * serviva; il prop non c'è più perché la risposta era la stessa ovunque — su
 * una tile ferma il `backdrop-filter` non ha niente da sfocare.
 *
 * `onSelect` (opzionale): quando la tile vive GIÀ dentro la pagina di destinazione
 * — le atmosfere nello stato idle di /scopri — navigare vorrebbe dire far cadere
 * e risalire lo stage per una ricerca che è in-place. Con `onSelect` il tap viene
 * gestito in JS e la navigazione annullata. Resta un `<a href>`: tastiera, tasto
 * destro, "apri in una nuova scheda" e crawler continuano a funzionare.
 */
export default function GenreTile({ href, label, sublabel, tone, bgClass, width = "auto", onSelect }) {
  const bg = bgClass || TONE_BG[tone] || TONE_BG.rust;
  // Il gradiente di volume sta dentro `.ft-carta-tinta` insieme a velo e grana:
  // sono tre livelli della stessa `background-image`, e tenerli separati
  // vorrebbe dire due utility che si contendono la stessa proprietà.
  const superficie = "ft-carta-tinta";
  return (
    <a
      href={href}
      onClick={
        onSelect
          ? (e) => {
              // Lascia passare i modificatori: cmd/ctrl-click apre in una scheda.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onSelect();
            }
          : undefined
      }
      className={`card card-interactive relative overflow-hidden flex flex-col justify-between ${bg} ${superficie} text-accent-ink p-4 h-32 ${
        width === "auto" ? "w-full" : width
      }`}
    >
      <span className="text-[17px] font-bold leading-[1.15] [text-wrap:balance] line-clamp-2">
        {label}
      </span>
      <span className="text-[12px] leading-[1.3] text-accent-ink/85 line-clamp-2 min-h-[2.6em]">
        {sublabel || ""}
      </span>
    </a>
  );
}
