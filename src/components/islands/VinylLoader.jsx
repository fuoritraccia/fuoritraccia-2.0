import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Attesa dei risultati nella modalità immersiva di /scopri — sostituisce il
 * vecchio disco singolo con un "campo di vinili": un mucchio di dischi
 * sparpagliati che fluttuano lenti, che poi si distaccano (di norma in tre,
 * ma `resultCount` segue il numero vero — vedi sotto) mentre gli altri
 * sfumano sullo sfondo. Geometria e logica di selezione portate da un
 * mockup statico (fotogrammi "ricerca"/"selezione", vedi Scaffale dischi
 * Scopri.pdf), adattate per essere vive: qui non sono due fotogrammi fissi
 * ma un loop continuo che si ferma quando i risultati sono pronti.
 *
 * Tre livelli per disco, e non è un dettaglio:
 * - l'ESTERNO porta la posizione/dimensione/opacità/blur, come inline style
 *   con una `transition` CSS — è quello che cambia quando `loading` passa da
 *   true a false (fase "ricerca" → "selezione") e viceversa;
 * - i due INTERNI (deriva + spin) portano `animation` CSS sempre in loop
 *   (`infinite`), MAI toccate dalla fase — separate perché entrambe animano
 *   `transform` e si sovrascriverebbero a vicenda su un solo livello (stesso
 *   motivo per cui il vecchio braccio del tonearm usava due gruppi annidati).
 * Questa separazione è ciò che permette al loop di durare un tempo
 * indefinito senza dover "congelare" un fotogramma per far partire la
 * transizione: la posizione esterna riparte in modo pulito da qualunque
 * punto la raggiunga, deriva e spin non si accorgono di niente.
 *
 * La rotazione va resa visibile con un segno asimmetrico sull'etichetta
 * (come già faceva il disco singolo): dei solchi concentrici sono
 * perfettamente simmetrici per rotazione, quindi ruotarli non si vedrebbe.
 *
 * Nessuna lettura di tema qui: i toni sono `rgb(var(--ft-accent))` ecc.,
 * quindi seguono `data-ft-tema` da soli. Il reduced-motion è coperto dalla
 * regola generale in fondo a global.css (azzera ogni `animation`/
 * `transition` del sito) — non serve replicarlo qui.
 */

// MENO dischi e più GRANDI, non il contrario: ogni disco costa tre livelli
// animati (esterno in transition, deriva e spin in animation infinite), e su
// desktop il campo è ~3,5 volte l'area di un telefono. Scendere di dieci
// dischi e alzarne la taglia copre più superficie costando meno — che è
// esattamente il compromesso chiesto dopo la prova dal vivo.
const COUNT = 18;
const SETTLE_MS = 900;

// tre toni identitari del sito, non superfici: restano fissi in entrambi i
// temi, come le atmosfere e i generi (vedi CLAUDE.md)
const TONES = ["rgb(var(--ft-accent))", "rgb(var(--ft-blue))", "rgb(var(--ft-mustard))"];

const frac = (v) => v - Math.floor(v);

// Posizioni in percentuale (0-100 su entrambi gli assi) così il campo regge
// qualunque larghezza senza JS di resize. La PROPORZIONE verticale del
// campo (più alto che largo) la dà solo `aspect-ratio:100/140` sul
// contenitore in CSS — qui l'asse Y deve restare 0-100 come l'asse X, non
// 0-140: `top:Y%` in CSS è sempre relativo a 0-100, mai alla proporzione
// del box. Con H=140 un disco su tre nasceva già sotto il bordo (tagliato
// da `overflow:hidden`), e quelli visibili restavano compressi nella metà
// alta — la causa vera del "troppo ammassati" segnalato, non la densità.
function buildField() {
  const W = 100;
  const H = 100;
  const margin = -6;
  const discs = [];
  for (let i = 0; i < COUNT; i++) {
    let x = margin + (W - 2 * margin) * frac(i * 0.6180339887 + 0.13);
    let y = margin + (H - 2 * margin) * frac(i * 0.7548776662 + 0.37);
    x += 5 * Math.sin(i * 3.13 + 1.1) + 2.2 * Math.sin(i * 7.7 + 0.4);
    y += 5 * Math.cos(i * 2.31 + 0.7) + 2.2 * Math.cos(i * 6.1 + 0.9);
    // dischi più piccoli di prima: con 28 invece di 18 (vedi "più
    // sparpagliati"), la stessa taglia di prima li avrebbe fatti accavallare
    // comunque anche a campo corretto
    // 16-34% invece di 9-19%: con 18 dischi la taglia di prima lasciava buchi
    // evidenti, soprattutto su desktop dove il campo è largo.
    const d = 16 + 18 * (0.5 + 0.5 * Math.sin(i * 2.7 + 0.9)) + 2.4 * Math.sin(i * 5.2);
    const dNorm = Math.min(1, Math.max(0, (d - 16) / 18));
    const rot = (((i * 53) % 60) - 30) * 0.6;
    // fase e durata proprie per spin/deriva: altrimenti il campo respira
    // all'unisono e si legge come un unico pattern che gira, non dischi
    // separati che fluttuano
    const spinDur = 16 + (i % 7) * 2.1;
    const spinDelay = -((i * 3.7) % spinDur);
    const driftDur = 9 + (i % 5) * 1.6;
    const driftDelay = -((i * 2.3) % driftDur);
    const driftDir = i % 2 === 0 ? 1 : -1;
    discs.push({
      i,
      x,
      y,
      d,
      dNorm,
      rot,
      tone: TONES[i % TONES.length],
      spinDur,
      spinDelay,
      driftDur,
      driftDelay,
      driftDir,
    });
  }
  return discs;
}

// stessa idea di `discsSelect` nel mockup: i prescelti vanno ai loro target
// fissi, gli altri si allontanano dal centro sfumando. Un layout per numero
// di risultati — non è solo "togliere un disco dai tre target": con due
// risultati i due dischi vanno ricentrati, non lasciati con un buco al
// posto del terzo.
const TARGET_SETS = {
  1: [{ x: 50, y: 50, d: 38, rot: -3 }],
  2: [
    { x: 37, y: 50, d: 34, rot: -5 },
    { x: 63, y: 50, d: 34, rot: 4 },
  ],
  3: [
    { x: 32, y: 46, d: 32, rot: -6 },
    { x: 66, y: 36, d: 35, rot: 4 },
    { x: 50, y: 62, d: 30, rot: -3 },
  ],
};
// stesse frazioni di prima per n=3 (0.2/0.55/0.85): non ammassate nel mazzo.
// Per n=1/2 la spaziatura conta meno — sono comunque pochi indici sparsi.
const PICK_FRACTIONS = {
  1: [0.5],
  2: [0.35, 0.7],
  3: [0.2, 0.55, 0.85],
};
const CENTER = { x: 50, y: 50 };

function buildSelection(discs, chosenIdx, targets) {
  return discs.map((g) => {
    const order = chosenIdx.indexOf(g.i);
    if (order !== -1) {
      const t = targets[order];
      return {
        i: g.i,
        x: t.x,
        y: t.y,
        d: t.d,
        rot: t.rot,
        opacity: 1,
        blur: 0,
        z: 20 + order,
        tone: TONES[order % TONES.length],
      };
    }
    const dx = (g.x - CENTER.x) * 1.16;
    const dy = (g.y - CENTER.y) * 1.16;
    return {
      i: g.i,
      x: CENTER.x + dx,
      y: CENTER.y + dy,
      d: g.d * 0.82,
      rot: g.rot,
      opacity: 0.08 + 0.1 * g.dNorm,
      blur: 2.2 + (1 - g.dNorm) * 1.2,
      z: 1,
      tone: g.tone,
    };
  });
}

function Disc({ base, target, phase, isChosen }) {
  const cur = phase === "selecting" ? target : null;
  const x = cur ? cur.x : base.x;
  const y = cur ? cur.y : base.y;
  const d = cur ? cur.d : base.d;
  const rot = cur ? cur.rot : base.rot;
  const opacity = cur ? cur.opacity : 0.55 + 0.4 * base.dNorm;
  // In fase "ricerca" NESSUN blur: era `(1 - dNorm) * 0.55`, cioè al massimo
  // mezzo pixel — invisibile, ma sufficiente a far creare al browser un
  // livello di filtro per OGNI disco, per tutta la durata dell'attesa. È il
  // costo che faceva laggare su desktop, dove il campo è molto più largo che
  // su telefono. Il blur resta dove si vede e dura un istante: i dischi non
  // scelti in fase "selezione". La profondità in fase "ricerca" la danno
  // taglia e opacità, che non costano niente.
  const blur = cur ? cur.blur : 0;
  const z = cur ? cur.z : Math.round(base.dNorm * 10);
  const tone = cur ? cur.tone : base.tone;
  // il guizzo: riproduce SOLO quando la classe compare (fase → "selecting"
  // per un disco scelto), non è un loop — se l'affinamento interrompe prima
  // che finisca, la classe sparisce col resto e non lascia residui
  const picked = phase === "selecting" && isChosen;

  return (
    <div
      className="ft-vinylfield-outer"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        width: `${d}%`,
        transform: `translate(-50%, -50%) rotate(${rot}deg)`,
        opacity,
        filter: blur ? `blur(${blur}px)` : "none",
        zIndex: z,
      }}
    >
      <div
        className="ft-vinylfield-drift"
        style={{
          "--ft-drift-dur": `${base.driftDur}s`,
          "--ft-drift-delay": `${base.driftDelay}s`,
          "--ft-drift-dir": base.driftDir,
        }}
      >
        <div
          className="ft-vinylfield-spin"
          style={{
            "--ft-spin-dur": `${base.spinDur}s`,
            "--ft-spin-delay": `${base.spinDelay}s`,
          }}
        >
          <div className={`ft-vinylfield-body${picked ? " is-picked" : ""}`}>
            <span className="ft-vinylfield-label" style={{ background: tone }}>
              <span className="ft-vinylfield-tick" />
            </span>
            <span className="ft-vinylfield-spindle" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function VinylLoader({ loading = true, resultCount = 3, onSettled }) {
  // Quanti risultati arriveranno davvero — di solito 3, ma la verifica
  // Discogs può scartarne uno o due (vedi CLAUDE.md, "riserve"): il campo
  // deve convergere sul numero VERO, non lasciare un target vuoto o un
  // disco di troppo. Il numero lo conosciamo nello stesso istante in cui
  // si entra in fase "selecting" (risultati già arrivati), quindi non c'è
  // un problema di tempismo.
  const n = Math.min(3, Math.max(1, Math.round(resultCount) || 3));

  const discs = useMemo(() => buildField(), []);
  const chosenIdx = useMemo(() => {
    // indici distinti, sparsi nel mazzo — non serve casualità vera: la
    // varietà del campo la dà già la geometria, qui conta solo che i
    // prescelti non siano ammassati
    return PICK_FRACTIONS[n].map((f) => Math.floor(COUNT * f));
  }, [n]);
  const targets = TARGET_SETS[n];
  const selection = useMemo(() => buildSelection(discs, chosenIdx, targets), [discs, chosenIdx, targets]);
  const selectionByIdx = useMemo(() => {
    const map = new Map();
    selection.forEach((s) => map.set(s.i, s));
    return map;
  }, [selection]);
  const chosenSet = useMemo(() => new Set(chosenIdx), [chosenIdx]);

  const [phase, setPhase] = useState("search");
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  });

  useEffect(() => {
    if (loading) {
      setPhase("search");
      return; // nessun timer armato in questo ramo: niente da pulire
    }
    setPhase("selecting");
    const t = setTimeout(() => onSettledRef.current?.(), SETTLE_MS);
    // se `loading` torna true prima che scatti — l'utente affina mentre i
    // dischi si stanno ancora assestando — React esegue QUESTA cleanup
    // prima di rieseguire l'effect: il timer si annulla da solo, nessun
    // `onSettled` in ritardo su una ricerca già ripartita.
    return () => clearTimeout(t);
  }, [loading]);

  return (
    <div
      className="ft-rise ft-vinylfield"
      aria-live="polite"
      aria-busy="true"
      aria-label="Sto cercando i dischi"
    >
      <div className="ft-vinylfield-stage">
        {discs.map((base) => (
          <Disc
            key={base.i}
            base={base}
            target={selectionByIdx.get(base.i)}
            phase={phase}
            isChosen={chosenSet.has(base.i)}
          />
        ))}
        {/* dentro il campo, non sotto: la sfumatura verso --ft-paper la rende
            leggibile mentre i dischi passano dietro — stesso trucco della
            barra di ricerca sticky, e del fotogramma originale nel PDF */}
        <div className="ft-vinylfield-fade" aria-hidden="true" />
        <p className="ft-vinylfield-caption font-mono text-[12px] uppercase tracking-meta text-ink-muted">
          Sto scegliendo per te…
        </p>
      </div>
    </div>
  );
}
