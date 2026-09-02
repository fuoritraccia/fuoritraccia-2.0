export default function SearchSkeleton({ count = 3 }) {
  return (
    <div className="ft-rise mt-9 sm:mt-11 flex flex-col gap-[26px]" aria-live="polite" aria-label="Sto cercando i dischi">
      {Array.from({ length: Math.max(1, count) }).map((_, i) => (
        <div
          key={i}
          className="bg-paper-card border border-ink shadow-card p-5 sm:py-[26px] sm:px-[30px] grid gap-6 lg:gap-8 lg:grid-cols-[184px_minmax(0,1fr)_208px]"
        >
          <div>
            <div className="skeleton aspect-square w-full"></div>
            <div className="skeleton h-3 w-2/3 mt-3"></div>
          </div>
          <div className="min-w-0">
            <div className="skeleton h-3 w-40"></div>
            <div className="skeleton h-9 w-3/4 mt-3"></div>
            <div className="skeleton h-4 w-1/3 mt-3"></div>
            <div className="skeleton h-3.5 w-full mt-4"></div>
            <div className="skeleton h-3.5 w-[88%] mt-2"></div>
            <div className="flex gap-3 mt-5">
              <div className="skeleton h-9 w-20"></div>
              <div className="skeleton h-9 w-32"></div>
              <div className="skeleton h-9 w-28"></div>
            </div>
          </div>
          <div className="border-t border-ink/25 pt-4 lg:border-t-0 lg:border-l lg:border-ink/25 lg:pl-6 lg:pt-0 space-y-2">
            <div className="skeleton h-3 w-16"></div>
            <div className="skeleton h-3 w-24"></div>
            <div className="skeleton h-3 w-20"></div>
            <div className="skeleton h-3 w-24"></div>
          </div>
        </div>
      ))}
    </div>
  );
}
