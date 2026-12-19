import { CalendarClock } from 'lucide-react'
import { useState } from 'react'
import { formatDate } from '../../utils/format'
import { StatusBadge } from '../StatusBadge'

const TABS = [
  { key: 'overdue', label: 'Overdue', countKey: 'overdueCount', accent: 'text-rose-700 bg-rose-50' },
  { key: 'dueToday', label: 'Due Today', countKey: 'dueTodayCount', accent: 'text-amber-800 bg-amber-50' },
  { key: 'upcoming', label: 'Upcoming', countKey: 'upcomingCount', accent: 'text-indigo-700 bg-indigo-50' },
]

export function FollowUpOverviewCard({ followUps, loading, onSelectApplication }) {
  const [activeTab, setActiveTab] = useState('overdue')
  const items = followUps?.[activeTab] || []

  return (
    <section
      aria-label="Follow-up overview"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Follow-up Overview</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
          Live status · excludes Offer/Rejected/Withdrawn
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Follow-up categories">
        {TABS.map((tab) => {
          const count = followUps?.[tab.countKey] ?? 0
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                selected
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${tab.accent}`}>
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
          No {activeTab === 'dueToday' ? 'follow-ups due today' : `${activeTab} follow-ups`}.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item._id}>
              <button
                type="button"
                onClick={() => onSelectApplication(item)}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.company}</p>
                  <p className="truncate text-xs text-slate-500">{item.role}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <StatusBadge status={item.status} />
                  <span
                    className={`text-xs font-medium tabular-nums ${
                      activeTab === 'overdue' ? 'text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    {formatDate(item.nextFollowUpDate)}
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
