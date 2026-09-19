import { useEffect, useRef, useState } from "react";

/**
 * Attesa dei risultati nella modalità immersiva di /scopri — sostituisce
 * `SearchSkeleton` lì soltanto.
 *
 * Un disco solo, ripreso dalla versione precedente al "campo di vinili"
 * (commit 1222d33) e rimesso in servizio il 2026-09-19: il campo di N dischi
 * fluttuanti non convinceva e su desktop costava troppo. Qui gli oggetti
 * animati sono tre in tutto (disco, discesa del braccio, deriva sul solco),
 * non 18×3.
 *
 * Tutto in un SVG: il disco gira a 33⅓ giri (un giro in 1.8s, la velocità
 * vera), il braccio scende dal riposo e appoggia la puntina sul bordo con un
 * assestamento, poi deriva lentissimo verso il centro come farebbe davvero
 * seguendo il solco. Il riflesso di luce NON ruota col disco: sta fermo, è la
 * lampada della stanza — è quello che rende leggibile la rotazione.
 *
 * **Il braccio entra E esce.** Alla fine del caricamento non sparisce di
 * colpo insieme al resto: `loading` passa a false, il braccio si solleva e
 * torna al suo appoggio, e solo a quel punto (`EXIT_MS`) `onSettled` dice a
 * `ScopriApp` di mostrare le card. È lo stesso patto che aveva il campo di
 * vinili con la sua fase "selezione" — cambia l'animazione, non il contratto:
 * il componente resta montato un attimo oltre `loading` e avvisa quando ha
 * finito. Se l'utente affina mentre il braccio si sta alzando, `loading`
 * torna true, la cleanup dell'effect annulla il timer e il braccio riscende
 * senza casi speciali.
 *
 * Perché `animation` e non `transition` sulla discesa: il loader nasce già
 * montato quando la richiesta parte, quindi non c'è nessun cambio di classe
 * da cui far partire una transizione — in una versione ancora precedente il
 * braccio nasceva già "abbassato" e non si muoveva affatto.
 *
 * Colori: il vinile resta bruno scuro in entrambi i temi (identità di
 * contenuto, non superficie — stessa logica delle atmosfere), con un filetto
 * in `--ft-ink` che lo stacca anche quando il fondo è scuro quanto lui;
 * etichetta e foro leggono le variabili, quindi seguono `data-ft-tema` da
 * soli. Il braccio invece è ARGENTO fisso: è metallo, non una superficie del
 * sito, e capovolgerlo col tema lo farebbe sparire nel disco sul chiaro o nel
 * fondo sullo scuro. Il reduced-motion è coperto dalla regola generale in
 * fondo a global.css — non serve replicarlo qui.
 */

// quanto dura l'uscita del braccio prima di cedere il posto alle card:
// deve combaciare con `ft-tonearm-lift` in global.css
const EXIT_MS = 720;

// Argento: tre toni fissi, gli stessi in tema chiaro e scuro. Il tubo è reso
// con due tratti sovrapposti più un filo di riflesso spostato di lato — un
// gradiente su `stroke` costerebbe una `<defs>` in più per lo stesso effetto.
const ARGENTO_SCURO = "#9AA0A6"; // ombra / corpo della testina
const ARGENTO = "#C8CCD0"; // tono base del metallo
const ARGENTO_CHIARO = "#E6E9EC"; // riflesso

export default function VinylLoader({ loading = true, onSettled }) {
  // false = si cerca, il braccio è giù; true = risultati arrivati, il
  // braccio si solleva e si allontana.
  const [uscita, setUscita] = useState(false);

  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  });

  useEffect(() => {
    if (loading) {
      setUscita(false);
      return; // nessun timer armato in questo ramo: niente da pulire
    }
    setUscita(true);
    const t = setTimeout(() => onSettledRef.current?.(), EXIT_MS);
    // se `loading` torna true prima che scatti — l'utente affina mentre il
    // braccio si sta alzando — React esegue QUESTA cleanup prima di
    // rieseguire l'effect: il timer si annulla da solo, nessun `onSettled`
    // in ritardo su una ricerca già ripartita.
    return () => clearTimeout(t);
  }, [loading]);

  return (
    <div
      className="ft-rise ft-vinylwait"
      aria-live="polite"
      aria-busy={loading ? "true" : "false"}
      aria-label="Sto cercando i dischi"
    >
      <svg
        viewBox="0 0 220 200"
        className="w-[260px] max-w-[78vw] h-auto"
        role="img"
        aria-hidden="true"
      >
        <defs>
          {/* riflesso: una banda chiara obliqua che attraversa il disco */}
          <linearGradient id="ftSheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0" />
            <stop offset="42%" stopColor="#fff" stopOpacity="0.13" />
            <stop offset="52%" stopColor="#fff" stopOpacity="0.18" />
            <stop offset="62%" stopColor="#fff" stopOpacity="0.13" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="ftDiscClip">
            <circle cx="86" cy="100" r="74" />
          </clipPath>
        </defs>

        {/* --- disco ------------------------------------------------------ */}
        <g className="ft-vinyl-disc">
          <circle cx="86" cy="100" r="74" fill="#17120E" />
          {/* solchi */}
          {[68, 62, 56, 50, 44, 38].map((r) => (
            <circle
              key={r}
              cx="86"
              cy="100"
              r={r}
              fill="none"
              stroke="#F2E4CD"
              strokeOpacity="0.06"
              strokeWidth="1"
            />
          ))}
          {/* etichetta centrale: l'unico accento, come sempre nel sito */}
          <circle cx="86" cy="100" r="27" fill="rgb(var(--ft-accent))" />
          <circle cx="86" cy="100" r="27" fill="none" stroke="#000" strokeOpacity="0.12" />
          {/* due trattini sull'etichetta: rendono visibile che sta girando */}
          <rect x="82" y="79" width="8" height="2" rx="1" fill="#FFF7EA" fillOpacity="0.45" />
          <rect x="82" y="119" width="8" height="2" rx="1" fill="#FFF7EA" fillOpacity="0.25" />
          {/* foro */}
          <circle cx="86" cy="100" r="3.2" fill="rgb(var(--ft-paper))" />
        </g>

        {/* Il filetto che stacca il disco dal fondo scuro sta FUORI dal gruppo
            che ruota: è un cerchio, ruotarlo non si vedrebbe, e tenerlo fermo
            evita un nodo in più dentro l'animazione. */}
        <circle
          cx="86"
          cy="100"
          r="74"
          fill="none"
          stroke="rgb(var(--ft-ink) / 0.18)"
          strokeWidth="1"
        />

        {/* riflesso fermo, sopra il disco che ruota */}
        <g clipPath="url(#ftDiscClip)">
          <rect x="12" y="26" width="148" height="148" fill="url(#ftSheen)" />
        </g>

        {/* --- braccio ----------------------------------------------------- */}
        {/* Due rotazioni annidate attorno allo stesso perno: la discesa (o la
            risalita, in uscita) e la deriva lungo il solco. Separate, così
            non si sovrascrivono. */}
        <g className={`ft-tonearm-drop${uscita ? " is-leaving" : ""}`}>
          <g className="ft-tonearm-track">
            {/* Asta: perno (186,42) → testina (140,138). A rotate(0) la puntina
                cade a raggio 66 dal centro del disco, cioè appena dentro il
                bordo (74) — l'inizio del primo solco. La deriva positiva la
                porta verso il centro; a riposo (-13°) è fuori dal disco.
                Tre tratti sovrapposti = tubo metallico: scuro sotto, argento
                sopra, e il filo di luce spostato di un pixel in perpendicolare
                all'asse. */}
            <line
              x1="186"
              y1="42"
              x2="140"
              y2="138"
              stroke={ARGENTO_SCURO}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <line
              x1="186"
              y1="42"
              x2="140"
              y2="138"
              stroke={ARGENTO}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <line
              x1="185.1"
              y1="41.6"
              x2="139.1"
              y2="137.6"
              stroke={ARGENTO_CHIARO}
              strokeWidth="0.9"
              strokeLinecap="round"
              strokeOpacity="0.9"
            />
            {/* testina: allineata all'asse dell'asta (115.6°), con la puntina */}
            <g transform="translate(140 138) rotate(116)">
              <rect x="-3" y="-4.5" width="16" height="9" rx="2" fill={ARGENTO_SCURO} />
              <rect
                x="-1.8"
                y="-3.3"
                width="13.6"
                height="3.4"
                rx="1.4"
                fill={ARGENTO_CHIARO}
                fillOpacity="0.55"
              />
              <path
                d="M12 0 L15.5 0"
                stroke={ARGENTO_CHIARO}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </g>
            {/* contrappeso dietro il perno */}
            <line
              x1="186"
              y1="42"
              x2="198"
              y2="27"
              stroke={ARGENTO_SCURO}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <line
              x1="186"
              y1="42"
              x2="198"
              y2="27"
              stroke={ARGENTO}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="200" cy="25" r="6" fill={ARGENTO_SCURO} />
            <circle cx="200" cy="25" r="6" fill="none" stroke={ARGENTO_CHIARO} strokeWidth="1.2" />
          </g>
        </g>

        {/* perno: fermo, il braccio ruota attorno a lui */}
        <circle cx="186" cy="42" r="8.5" fill={ARGENTO} />
        <circle cx="186" cy="42" r="8.5" fill="none" stroke={ARGENTO_SCURO} strokeWidth="1.2" />
        <circle cx="186" cy="42" r="2.4" fill={ARGENTO_SCURO} />
      </svg>

      <p className="font-mono text-[12px] uppercase tracking-meta text-ink-muted">
        Sto scegliendo per te…
      </p>
    </div>
  );
}
