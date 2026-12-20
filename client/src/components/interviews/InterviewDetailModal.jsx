import {
  Ban,
  Bell,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  INTERVIEW_OUTCOMES,
  getInterviewOutcomeClass,
  getInterviewStatusStyle,
} from '../../constants/interviews'
import { getReminderStateBadgeClass } from '../../constants/reminders'
import { remindersApi } from '../../services/reminders'
import { isSafeHttpUrl } from '../../utils/format'
import {
  formatCountdown,
  formatDurationMinutes,
  formatInterviewDate,
  formatInterviewTime,
} from '../../utils/timezone'

export function InterviewDetailModal({
  interview,
  displayTimeZone,
  busy = false,
  reminderRefreshTick = 0,
  onAddReminder,
  onClose,
  onEdit,
  onQuickUpdate,
  onDelete,
  onViewApplication,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])

  const remKey = interview?._id ? `${interview._id}|${reminderRefreshTick}` : null
  const [remState, setRemState] = useState({ key: null, data: [] })

  useEffect(() => {
    if (!remKey || !interview?._id) return undefined
    const controller = new AbortController()
    const currentKey = remKey
    remindersApi
      .list(
        { interview: interview._id, tz: displayTimeZone || interview.timezone || 'UTC', limit: 15 },
        { signal: controller.signal },
      )
      .then((res) => setRemState({ key: currentKey, data: res.data || [] }))
      .catch(() => {})
    return () => controller.abort()
  }, [remKey, interview?._id, displayTimeZone, interview?.timezone])

  const ivReminders = remState.key === remKey ? remState.data : []

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [busy, onClose])

  if (!interview) return null

  const tz = displayTimeZone || interview.timezone || 'UTC'
  const statusStyle = getInterviewStatusStyle(interview.status)
  const safeMeetingUrl = isSafeHttpUrl(interview.meetingUrl)
  const isUpcoming =
    interview.status === 'Scheduled' && new Date(interview.startAt).getTime() > nowMs

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interview-detail-title"
    >
      <button
        type="button"
        aria-label="Close details backdrop"
        onClick={() => !busy && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle.badge}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                {interview.status}
              </span>
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${getInterviewOutcomeClass(interview.outcome)}`}>
                Outcome: {interview.outcome}
              </span>
              {isUpcoming && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 tabular-nums">
                  {formatCountdown(interview.startAt, nowMs)}
                </span>
              )}
            </div>
            <h2 id="interview-detail-title" className="mt-2 truncate text-lg font-semibold text-slate-900">
              {interview.title}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {interview.application?.company} · {interview.application?.role} · Round {interview.roundNumber} ({interview.interviewType})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close interview details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Date</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-slate-900 tabular-nums">
                <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {formatInterviewDate(interview.startAt, tz)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Time &amp; Duration</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-slate-900 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  {formatInterviewTime(interview.startAt, tz)} – {formatInterviewTime(interview.endAt, tz)} ({formatDurationMinutes(interview.startAt, interview.endAt)})
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Timezone</dt>
              <dd className="mt-1 text-slate-900">{tz}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Meeting Mode</dt>
              <dd className="mt-1 text-slate-900">{interview.meetingMode}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Interviewer</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-slate-900">
                <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {interview.interviewerName || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Meeting Link / Location</dt>
              <dd className="mt-1">
                {interview.meetingMode === 'Online' && safeMeetingUrl ? (
                  <a
                    href={interview.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:underline"
                  >
                    Join meeting
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : interview.meetingMode === 'In Person' && interview.location ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-900">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {interview.location}
                  </span>
                ) : (
                  <span className="text-slate-500">—</span>
                )}
              </dd>
            </div>
          </dl>

          {/* Record Outcome & Quick Status Controls */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white p-3.5">
            <label htmlFor="detail-outcome" className="text-xs font-medium text-slate-600">
              Outcome:
            </label>
            <select
              id="detail-outcome"
              disabled={busy}
              value={interview.outcome}
              onChange={(e) => onQuickUpdate(interview, { outcome: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {INTERVIEW_OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>

            <div className="ml-auto flex flex-wrap gap-2">
              {interview.status !== 'Completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onQuickUpdate(interview, { status: 'Completed' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Completed
                </button>
              )}
              {interview.status === 'Scheduled' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onQuickUpdate(interview, { status: 'Cancelled' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel Interview
                </button>
              )}
            </div>
          </div>

          {interview.preparationNotes && (
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Preparation Notes
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-white p-3.5 text-sm leading-relaxed text-slate-700">
                {interview.preparationNotes}
              </p>
            </div>
          )}

          {interview.notes && (
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Notes
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-white p-3.5 text-sm leading-relaxed text-slate-700">
                {interview.notes}
              </p>
            </div>
          )}

          <section aria-label="Interview reminders">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Reminders ({ivReminders.length})
                </h3>
              </div>
              {onAddReminder && (
                <button
                  type="button"
                  onClick={() => onAddReminder(interview)}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Reminder
                </button>
              )}
            </div>
            {ivReminders.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-500">
                No active reminders linked to this interview.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {ivReminders.map((rem) => (
                  <li
                    key={rem._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{rem.title}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatInterviewDate(rem.effectiveDueAt, tz)} ·{' '}
                        {formatInterviewTime(rem.effectiveDueAt, tz)}
                      </p>
                    </div>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getReminderStateBadgeClass(rem.displayState)}`}>
                      {rem.displayState}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onDelete(interview)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
            {interview.application?._id && onViewApplication && (
              <button
                type="button"
                onClick={() => onViewApplication(interview.application)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                View Application
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onEdit(interview)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit / Reschedule
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
