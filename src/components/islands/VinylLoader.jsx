/**
 * Attesa dei risultati nella modalità immersiva di /scopri — sostituisce
 * `SearchSkeleton` lì soltanto.
 *
 * Tutto in un SVG: il disco gira a 33⅓ giri (un giro in 1.8s, la velocità
 * vera), il braccio scende dal riposo e appoggia la puntina sul bordo con un
 * assestamento, poi deriva lentissimo verso il centro come farebbe davvero
 * seguendo il solco. Il riflesso di luce NON ruota col disco: sta fermo, è la
 * lampada della stanza — è quello che rende leggibile la rotazione.
 *
 * La versione precedente era di fatto ferma: il braccio nasceva già con la
 * classe `is-playing` addosso, quindi la transizione da "alzato" ad
 * "abbassato" non avveniva mai. Qui la discesa è un'`animation`, che parte da
 * sola al mount e non dipende da un cambio di stato che non arriva mai.
 */
export default function VinylLoader() {
  return (
    <div
      className="ft-rise flex flex-col items-center gap-5 py-14"
      aria-live="polite"
      aria-busy="true"
      aria-label="Sto cercando i dischi"
    >
      <svg
        viewBox="0 0 220 200"
        className="w-[220px] h-[200px] max-w-full"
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
          <circle cx="86" cy="100" r="27" fill="#C1471E" />
          <circle cx="86" cy="100" r="27" fill="none" stroke="#000" strokeOpacity="0.12" />
          {/* due trattini sull'etichetta: rendono visibile che sta girando */}
          <rect x="82" y="79" width="8" height="2" rx="1" fill="#FFF7EA" fillOpacity="0.45" />
          <rect x="82" y="119" width="8" height="2" rx="1" fill="#FFF7EA" fillOpacity="0.25" />
          {/* foro */}
          <circle cx="86" cy="100" r="3.2" fill="#EFE4CF" />
        </g>

        {/* riflesso fermo, sopra il disco che ruota */}
        <g clipPath="url(#ftDiscClip)">
          <rect x="12" y="26" width="148" height="148" fill="url(#ftSheen)" />
        </g>

        {/* --- braccio ----------------------------------------------------- */}
        {/* Due rotazioni annidate attorno allo stesso perno: la discesa e la
            deriva lungo il solco. Separate, così non si sovrascrivono. */}
        <g className="ft-tonearm-drop">
          <g className="ft-tonearm-track">
            {/* Asta: perno (186,42) → testina (140,138). A rotate(0) la puntina
                cade a raggio 66 dal centro del disco, cioè appena dentro il
                bordo (74) — l'inizio del primo solco. La deriva positiva la
                porta verso il centro; a riposo (-13°) è fuori dal disco. */}
            <line
              x1="186"
              y1="42"
              x2="140"
              y2="138"
              stroke="#4A3D30"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            {/* testina: allineata all'asse dell'asta (115.6°), con la puntina */}
            <g transform="translate(140 138) rotate(116)">
              <rect x="-3" y="-4.5" width="16" height="9" rx="2" fill="#3A3026" />
              <path d="M12 0 L15.5 0" stroke="#5C4F41" strokeWidth="1.8" strokeLinecap="round" />
            </g>
            {/* contrappeso dietro il perno */}
            <line
              x1="186"
              y1="42"
              x2="198"
              y2="27"
              stroke="#4A3D30"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <circle cx="200" cy="25" r="6" fill="#3A3026" />
          </g>
        </g>

        {/* perno: fermo, il braccio ruota attorno a lui */}
        <circle cx="186" cy="42" r="8.5" fill="#E7DAC1" />
        <circle cx="186" cy="42" r="8.5" fill="none" stroke="currentColor" strokeOpacity="0.18" />
        <circle cx="186" cy="42" r="2.4" fill="#5C4F41" />
      </svg>

      <p className="font-mono text-[12px] uppercase tracking-meta text-ink-muted">
        In ascolto…
      </p>
    </div>
  );
}
