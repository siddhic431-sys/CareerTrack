export function StatCardSkeleton() {
  return (
    <div
      className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs"
      aria-busy="true"
      aria-label="Loading statistic"
    >
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-20 animate-pulse rounded bg-slate-100" />
        <div className="h-8 w-8 animate-pulse rounded-lg bg-slate-100" />
      </div>
      <div className="mt-3 h-7 w-14 animate-pulse rounded bg-slate-100" />
      <div className="mt-2 h-3 w-24 animate-pulse rounded bg-slate-100" />
    </div>
  )
}

export function ChartSkeleton({ heightClass = 'h-64' }) {
  return (
    <div
      className={`flex ${heightClass} w-full flex-col justify-between rounded-lg bg-slate-50/70 p-4`}
      aria-busy="true"
      aria-label="Loading chart"
    >
      <div className="flex items-end gap-2 h-full">
        {[35, 55, 40, 75, 60, 85, 50, 68, 45, 72].map((pct, i) => (
          <div
            key={i}
            className="flex-1 animate-pulse rounded-t bg-slate-200/70"
            style={{ height: `${pct}%` }}
          />
        ))}
      </div>
    </div>
  )
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Loading applications">
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-56 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="hidden h-6 w-20 animate-pulse rounded-full bg-slate-100 sm:block" />
          <div className="hidden h-4 w-24 animate-pulse rounded bg-slate-100 md:block" />
          <div className="h-7 w-20 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  )
}
