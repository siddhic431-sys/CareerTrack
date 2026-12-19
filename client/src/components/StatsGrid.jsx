import { AlertCircleIcon, RefreshIcon } from './Icons'

const STAT_CARDS = [
  {
    key: 'total',
    label: 'Total Applications',
    filterStatus: '',
    accent: 'bg-indigo-500',
    valueClass: 'text-slate-900',
  },
  {
    key: 'Saved',
    label: 'Saved',
    filterStatus: 'Saved',
    accent: 'bg-slate-400',
    valueClass: 'text-slate-900',
  },
  {
    key: 'Applied',
    label: 'Applied',
    filterStatus: 'Applied',
    accent: 'bg-blue-500',
    valueClass: 'text-blue-700',
  },
  {
    key: 'Interview',
    label: 'Interviews',
    filterStatus: 'Interview',
    accent: 'bg-violet-500',
    valueClass: 'text-violet-700',
  },
  {
    key: 'Offer',
    label: 'Offers',
    filterStatus: 'Offer',
    accent: 'bg-emerald-500',
    valueClass: 'text-emerald-700',
  },
  {
    key: 'Rejected',
    label: 'Rejected',
    filterStatus: 'Rejected',
    accent: 'bg-rose-500',
    valueClass: 'text-rose-700',
  },
]

export function StatsGrid({ stats, loading, error, onRetry, onFilterByStatus }) {
  if (error) {
    return (
      <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-medium text-rose-900">Unable to load dashboard statistics</p>
            <p className="text-xs text-rose-700">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    )
  }

  return (
    <section aria-label="Application statistics" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4 xl:grid-cols-6">
        {STAT_CARDS.map((card) => {
          const value =
            card.key === 'total' ? (stats?.total ?? 0) : (stats?.byStatus?.[card.key] ?? 0)

          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onFilterByStatus(card.filterStatus)}
              disabled={loading}
              className="group relative overflow-hidden rounded-xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:hover:border-slate-200/80 disabled:hover:shadow-xs"
            >
              <span className={`absolute inset-x-0 top-0 h-0.5 ${card.accent} opacity-80`} />
              <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700">
                {card.label}
              </p>
              {loading ? (
                <div className="mt-2 h-8 w-12 animate-pulse rounded-md bg-slate-100" />
              ) : (
                <p
                  className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${card.valueClass}`}
                >
                  {value}
                </p>
              )}
            </button>
          )
        })}
      </div>

      {!loading && stats && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-xs text-slate-500">
          <span>
            Assessments:{' '}
            <strong className="font-semibold text-slate-700 tabular-nums">
              {stats.byStatus?.Assessment ?? 0}
            </strong>
          </span>
          <span>
            Withdrawn:{' '}
            <strong className="font-semibold text-slate-700 tabular-nums">
              {stats.byStatus?.Withdrawn ?? 0}
            </strong>
          </span>
          <span>
            Upcoming follow-ups:{' '}
            <strong className="font-semibold text-indigo-700 tabular-nums">
              {stats.upcomingFollowUps ?? 0}
            </strong>
          </span>
        </div>
      )}
    </section>
  )
}
