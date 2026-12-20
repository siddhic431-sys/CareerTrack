import { AlertCircle, ArrowRight, Bell, CheckCircle2, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getPriorityStyle } from '../constants/reminders'
import { useAuth } from '../hooks/useAuth'
import {
  formatInterviewDate,
  formatInterviewTime,
  getBrowserTimeZone,
} from '../utils/timezone'

export function DashboardRemindersCard({
  summary,
  loading,
  error,
  onRetry,
  onQuickComplete,
  completing = false,
}) {
  const { user } = useAuth()
  const timeZone =
    user?.timezone && user.timezone !== 'UTC' ? user.timezone : getBrowserTimeZone()
  const timeFormat = user?.timeFormat || '12h'
  const dateFormat = user?.dateFormat || 'MMM d, yyyy'
  const counts = summary?.counts || { overdue: 0, dueToday: 0, upcoming: 0, completed: 0 }
  const nextReminder = summary?.nextReminder || null
  const priorityStyle = nextReminder ? getPriorityStyle(nextReminder.priority) : null

  return (
    <section
      aria-label="Reminders and today's tasks"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Today&apos;s Tasks &amp; Reminders</h2>
        </div>
        {!loading && !error && (counts.overdue > 0 || counts.dueToday > 0) && (
          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums">
            {counts.overdue + counts.dueToday} active
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-center">
          <AlertCircle className="mx-auto h-5 w-5 text-rose-500" aria-hidden="true" />
          <p className="mt-1 text-xs font-medium text-rose-900">Unable to load reminders</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg bg-rose-50/70 px-3 py-2">
              <p className="text-[11px] font-medium text-rose-700">Overdue</p>
              <p className="text-lg font-semibold text-rose-800 tabular-nums">{counts.overdue}</p>
            </div>
            <div className="rounded-lg bg-indigo-50/70 px-3 py-2">
              <p className="text-[11px] font-medium text-indigo-700">Due Today</p>
              <p className="text-lg font-semibold text-indigo-800 tabular-nums">{counts.dueToday}</p>
            </div>
          </div>

          {nextReminder ? (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityStyle.badge}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${priorityStyle.dot}`} aria-hidden="true" />
                      {nextReminder.priority}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {nextReminder.displayState}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-slate-900">
                    {nextReminder.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    {formatInterviewDate(nextReminder.effectiveDueAt, timeZone, dateFormat)} ·{' '}
                    {formatInterviewTime(nextReminder.effectiveDueAt, timeZone, timeFormat)}
                  </p>
                </div>
                {onQuickComplete && (
                  <button
                    type="button"
                    disabled={completing}
                    onClick={() => onQuickComplete(nextReminder)}
                    aria-label="Mark reminder complete"
                    className="shrink-0 rounded-lg border border-emerald-200 bg-white p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-3 text-center text-xs text-slate-500">
              All caught up! No pending reminders.
            </p>
          )}

          <Link
            to="/reminders"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            View All Reminders
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  )
}
