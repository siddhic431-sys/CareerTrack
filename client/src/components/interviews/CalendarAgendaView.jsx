import { Calendar, Clock } from 'lucide-react'
import { useMemo } from 'react'
import {
  getInterviewOutcomeClass,
  getInterviewStatusStyle,
} from '../../constants/interviews'
import {
  formatDurationMinutes,
  formatInterviewDate,
  formatInterviewTime,
  getDateKeyInTimeZone,
} from '../../utils/timezone'

export function CalendarAgendaView({ interviews, displayTimeZone, onSelectInterview }) {
  const groups = useMemo(() => {
    const map = new Map()
    const sorted = [...interviews].sort(
      (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime(),
    )
    for (const item of sorted) {
      const key = getDateKeyInTimeZone(item.startAt, displayTimeZone)
      if (!map.has(key)) map.set(key, { key, label: formatInterviewDate(item.startAt, displayTimeZone), items: [] })
      map.get(key).items.push(item)
    }
    return Array.from(map.values())
  }, [interviews, displayTimeZone])

  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <Calendar className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-slate-800">No interviews found</p>
        <p className="mt-1 text-xs text-slate-500">
          Schedule an interview or adjust your status filter.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section
          key={group.key}
          className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs"
        >
          <header className="border-b border-slate-100 bg-slate-50/75 px-4 py-2.5 text-xs font-semibold text-slate-700">
            {group.label}
          </header>
          <ul className="divide-y divide-slate-100">
            {group.items.map((item) => {
              const style = getInterviewStatusStyle(item.status)
              return (
                <li key={item._id}>
                  <button
                    type="button"
                    onClick={() => onSelectInterview(item)}
                    className="flex w-full flex-col gap-2 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.application?.company} — {item.title}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {item.application?.role} · Round {item.roundNumber} · {item.interviewType}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {formatInterviewTime(item.startAt, displayTimeZone)} –{' '}
                        {formatInterviewTime(item.endAt, displayTimeZone)} (
                        {formatDurationMinutes(item.startAt, item.endAt)})
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${style.badge}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                        {item.status}
                      </span>
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${getInterviewOutcomeClass(item.outcome)}`}>
                        {item.outcome}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
