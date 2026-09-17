/**
 * Icone delle piattaforme di ascolto, per i pulsanti della scheda di dettaglio.
 *
 * Sono GLIFI DI CASA, non i marchi ufficiali: SVG di linea 24×24 in
 * `currentColor`, disegnati con la stessa mano delle icone di navigazione
 * (vedi CLAUDE.md, "Icone"). Due motivi. Il primo e' di coerenza: i loghi
 * originali sono a colori pieni, con gradienti e proporzioni proprie, e in
 * una riga di pillole su carta vintage stonerebbero uno per uno. Il secondo e'
 * che un marchio incollato invecchia male — cambia, e la copia nel repo no.
 *
 * Restano riconoscibili perche' riprendono la GEOMETRIA di ciascuno: il
 * cerchio con le tre onde, il rettangolo col triangolo, il cerchio col
 * triangolo, la nota, il sorriso. Se un giorno si vorranno i marchi veri,
 * si sostituiscono qui dentro e basta: l'overlay non sa cosa disegna.
 *
 * `id` sono quelli di `src/data/streaming.js`, gli stessi che risponde
 * `api/links.js`.
 */

const TRATTO = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

const GLIFI = {
  // Cerchio e tre onde concentriche.
  spotify: (
    <>
      <circle cx="12" cy="12" r="9" {...TRATTO} />
      <path d="M7.2 9.3c3.3-.9 7-.5 9.7 1.3" {...TRATTO} />
      <path d="M7.9 12.5c2.7-.7 5.7-.4 8 1.1" {...TRATTO} />
      <path d="M8.6 15.5c2-.5 4.3-.3 6 .9" {...TRATTO} />
    </>
  ),

  // Nota doppia: il segno piu' antico per "musica", e quello che Apple usa.
  apple: (
    <>
      <path d="M9 17.5V7l9-2v10.5" {...TRATTO} />
      <circle cx="7" cy="17.5" r="2" {...TRATTO} />
      <circle cx="16" cy="15.5" r="2" {...TRATTO} />
    </>
  ),

  // Cerchio col triangolo: e' esattamente la forma di YouTube Music.
  ytmusic: (
    <>
      <circle cx="12" cy="12" r="9" {...TRATTO} />
      <path d="M10.3 8.7 16 12l-5.7 3.3z" {...TRATTO} />
    </>
  ),

  // Rettangolo arrotondato col triangolo: la forma di YouTube.
  youtube: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" {...TRATTO} />
      <path d="M10.3 9.3 15.7 12l-5.4 2.7z" {...TRATTO} />
    </>
  ),

  // Nota piu' il sorriso, che e' il segno di Amazon.
  amazon: (
    <>
      <path d="M10 14V6.8l7-1.5V12" {...TRATTO} />
      <circle cx="8.2" cy="14.2" r="1.8" {...TRATTO} />
      <circle cx="15.2" cy="12.4" r="1.8" {...TRATTO} />
      <path d="M4 18.6c2.3 1.5 5 2.3 8 2.3s5.7-.8 8-2.3" {...TRATTO} />
    </>
  ),
};

/**
 * @param {{ id: string, className?: string }} props
 * `id` sconosciuto → non si disegna niente (nessun quadrato vuoto).
 */
export default function PlatformIcon({ id, className = "w-[18px] h-[18px]" }) {
  const glifo = GLIFI[id];
  if (!glifo) return null;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      {glifo}
    </svg>
  );
}
