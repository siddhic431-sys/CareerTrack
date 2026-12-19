import { Building2 } from 'lucide-react'

export function TopCompaniesCard({ companies = [], loading }) {
  const maxCount = Math.max(...companies.map((c) => c.count), 1)

  return (
    <section
      aria-label="Top companies"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">Top Companies</h2>
        <p className="mt-0.5 text-xs text-slate-500">Top 5 (case &amp; whitespace normalized)</p>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ) : companies.length === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
          <Building2 className="h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-xs text-slate-500">No companies tracked in this range yet.</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {companies.map((item) => {
            const width = Math.round((item.count / maxCount) * 100)
            return (
              <li key={item.company} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-slate-800">{item.company}</span>
                  <span className="shrink-0 text-slate-500 tabular-nums">
                    <strong className="font-semibold text-slate-900">{item.count}</strong> (
                    {item.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${width}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
