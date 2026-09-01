export default function SearchSkeleton({ count = 3 }) {
  return (
    <div className="ft-rise mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 items-start">
      {Array.from({ length: Math.max(1, count) }).map((_, i) => (
        <div key={i} className="glass rounded-2xl p-5 sm:p-8 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="skeleton h-5 w-20"></div>
            <div className="skeleton h-4 w-10"></div>
          </div>
          <div className="skeleton h-7 w-3/4 mt-1"></div>
          <div className="skeleton h-4 w-2/5"></div>
          <div className="skeleton h-14 w-full rounded-lg mt-2"></div>
        </div>
      ))}
    </div>
  );
}
