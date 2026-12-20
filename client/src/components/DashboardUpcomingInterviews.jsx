import { AlertCircle, ArrowRight, CalendarDays, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getInterviewStatusStyle } from '../constants/interviews'
import { useAuth } from '../hooks/useAuth'
import {
  formatCountdown,
  formatInterviewDate,
  formatInterviewTime,
  getBrowserTimeZone,
} from '../utils/timezone'

export function DashboardUpcomingInterviews({
  interviews = [],
  total = 0,
  loading,
  error,
  onRetry,
}) {
  const { user } = useAuth()
  const timeZone =
    user?.timezone && user.timezone !== 'UTC' ? user.timezone : getBrowserTimeZone()
  const timeFormat = user?.timeFormat || '12h'
  const dateFormat = user?.dateFormat || 'MMM d, yyyy'
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])

  const nextInterview = interviews[0] || null
  const remaining = interviews.slice(1, 4)

  return (
    <section
      aria-label="Upcoming interviews"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Upcoming Interviews</h2>
        </div>
        {!loading && !error && (
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 tabular-nums">
            {total}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-center">
          <AlertCircle className="mx-auto h-5 w-5 text-rose-500" aria-hidden="true" />
          <p className="mt-1.5 text-xs font-medium text-rose-900">Unable to load interviews</p>
          <p className="mt-0.5 text-[11px] text-rose-700">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      ) : !nextInterview ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
          <CalendarDays className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-xs font-medium text-slate-700">No upcoming interviews</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Schedule interviews from the calendar or any application&apos;s detail view.
          </p>
          <Link
            to="/interviews"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Open Interview Calendar
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Highlighted next interview */}
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-indigo-700 uppercase">
                  Next Scheduled
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                  {nextInterview.application?.company || nextInterview.title}
                </p>
                <p className="truncate text-xs text-slate-600">
                  {nextInterview.application?.role || nextInterview.title}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 tabular-nums">
                {formatCountdown(nextInterview.startAt, nowMs)}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 tabular-nums">
              <span className="font-medium text-slate-800">
                {formatInterviewDate(nextInterview.startAt, timeZone, dateFormat)}
              </span>
              <span>·</span>
              <span>
                {formatInterviewTime(nextInterview.startAt, timeZone, timeFormat)} ({timeZone})
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getInterviewStatusStyle(nextInterview.status).badge}`}
              >
                {nextInterview.interviewType}
              </span>
              {nextInterview.roundNumber && (
                <span className="text-[10px] font-medium text-slate-500">
                  Round {nextInterview.roundNumber}
                </span>
              )}
            </div>
          </div>

          {remaining.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {remaining.map((item) => (
                <li key={item._id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-900">
                      {item.application?.company || item.title}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{item.interviewType}</p>
                  </div>
                  <div className="shrink-0 text-right text-[11px] tabular-nums">
                    <p className="font-medium text-slate-700">
                      {formatInterviewDate(item.startAt, timeZone, dateFormat)}
                    </p>
                    <p className="text-slate-500">
                      {formatInterviewTime(item.startAt, timeZone, timeFormat)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <Link
            to="/interviews"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            View Calendar
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  )
}
