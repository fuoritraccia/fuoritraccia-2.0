/**
 * Riga orizzontale scrollabile con un titolo. Le card scorrono con snap; la
 * scrollbar è nascosta e il bordo destro svanisce, così è chiaro che la lista
 * continua oltre il margine.
 */
export default function CardRow({ title, action, children }) {
  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-4 mb-3.5 pr-1">
        <h2 className="text-row-title text-ink">{title}</h2>
        {action}
      </div>
      <div className="row-fade -mx-5 sm:-mx-6 lg:-mx-10">
        <div className="row-scroll px-5 sm:px-6 lg:px-10 pb-1">{children}</div>
      </div>
    </section>
  );
}
