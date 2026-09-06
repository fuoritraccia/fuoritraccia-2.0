export default function SearchSkeleton({ count = 3 }) {
  return (
    <div
      className="ft-rise mt-7 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-6"
      aria-live="polite"
      aria-label="Sto cercando i dischi"
    >
      {Array.from({ length: Math.max(1, count) }).map((_, i) => (
        <div key={i}>
          <div className="skeleton aspect-square w-full rounded" />
          <div className="skeleton h-3.5 w-3/4 mt-2.5" />
          <div className="skeleton h-3 w-1/2 mt-2" />
        </div>
      ))}
    </div>
  );
}
