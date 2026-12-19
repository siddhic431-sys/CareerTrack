import { Bell, CalendarClock } from 'lucide-react'
import { formatDate } from '../utils/format'
import { StatusBadge } from './StatusBadge'

export function UpcomingFollowUps({ items = [], loading, onSelect }) {
  return (
    <section
      aria-label="Upcoming follow-ups and reminders"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Upcoming Follow-ups</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
          Calendar soon
        </span>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-12 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
          <Bell className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-xs font-medium text-slate-700">No upcoming follow-ups</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Add a follow-up date to any active application to see it here. Full interview calendar
            and reminders are coming soon.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item._id}>
              <button
                type="button"
                onClick={() => onSelect(item)}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.company}</p>
                  <p className="truncate text-xs text-slate-500">{item.role}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-indigo-700 tabular-nums">
                    {formatDate(item.nextFollowUpDate)}
                  </p>
                  <div className="mt-1">
                    <StatusBadge status={item.status} />
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
