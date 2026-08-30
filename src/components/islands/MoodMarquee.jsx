// Un vocabolario più ricco delle 5 atmosfere di ricerca: qui sono solo
// decorative (nessun click, nessuna navigazione), servono a dare movimento
// e personalità alla home senza il tono "da principiante" delle vecchie
// etichette emoji + una parola.
const ROW_1 = [
  "Accendersi", "Ore piccole", "Camera oscura", "Cielo aperto",
  "Bassifondi", "Controluce", "Fuori giri", "Deriva",
];
const ROW_2 = [
  "Decomprimere", "Rewind", "Tunnel", "Strada aperta",
  "Vertigine", "Afterhours", "Static", "Riavvolgere",
];

function Row({ items, direction }) {
  const doubled = [...items, ...items]; // duplicato per il loop senza scatti
  return (
    <div className="overflow-hidden">
      <div className={`marquee-row ${direction === "left" ? "marquee-left" : "marquee-right"}`}>
        {doubled.map((label, i) => (
          <span
            key={`${label}-${i}`}
            className="shrink-0 glass rounded-full px-5 py-2.5 text-sm text-zinc-400 whitespace-nowrap"
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function MoodMarquee() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 py-2 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
      <Row items={ROW_1} direction="left" />
      <Row items={ROW_2} direction="right" />
    </div>
  );
}
