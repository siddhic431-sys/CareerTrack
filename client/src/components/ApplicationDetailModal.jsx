import { Bell, CalendarDays, Plus, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getInterviewOutcomeClass,
  getInterviewStatusStyle,
} from '../constants/interviews'
import { getPriorityStyle, getReminderStateBadgeClass } from '../constants/reminders'
import { applicationsApi } from '../services/applications'
import { interviewsApi } from '../services/interviews'
import { remindersApi } from '../services/reminders'
import { formatDate, formatDateTime, isSafeHttpUrl } from '../utils/format'
import {
  formatInterviewDate,
  formatInterviewTime,
  getBrowserTimeZone,
} from '../utils/timezone'
import {
  AlertCircleIcon,
  CalendarIcon,
  CloseIcon,
  EditIcon,
  ExternalLinkIcon,
  MailIcon,
  RefreshIcon,
  TrashIcon,
} from './Icons'
import { StatusBadge, WorkModeBadge } from './StatusBadge'
import { StatusTimeline } from './StatusTimeline'

function DetailItem({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-900">{children}</dd>
    </div>
  )
}

export function ApplicationDetailModal({
  isOpen,
  application,
  loading,
  error,
  interviewRefreshTick = 0,
  reminderRefreshTick = 0,
  onScheduleInterview,
  onAddReminder,
  onRetry,
  onClose,
  onEdit,
  onDelete,
}) {
  const displayTimeZone = useMemo(() => getBrowserTimeZone(), [])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const historyKey = isOpen && application?._id ? `${application._id}|${application.statusVersion ?? 0}` : null
  const [historyState, setHistoryState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (!historyKey || !application?._id) return undefined
    const controller = new AbortController()
    const currentKey = historyKey

    applicationsApi
      .getHistory(application._id, { signal: controller.signal })
      .then((res) => setHistoryState({ key: currentKey, data: res.data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setHistoryState({
          key: currentKey,
          data: null,
          error: err?.message || 'Unable to load status history.',
        })
      })

    return () => controller.abort()
  }, [historyKey, application?._id])

  const interviewsKey =
    isOpen && application?._id ? `${application._id}|${interviewRefreshTick}` : null
  const [interviewsState, setInterviewsState] = useState({ key: null, data: [], error: '' })

  useEffect(() => {
    if (!interviewsKey || !application?._id) return undefined
    const controller = new AbortController()
    const currentKey = interviewsKey

    interviewsApi
      .list({ application: application._id, limit: 50 }, { signal: controller.signal })
      .then((res) => setInterviewsState({ key: currentKey, data: res.data || [], error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setInterviewsState({
          key: currentKey,
          data: [],
          error: err?.message || 'Unable to load interviews for this application.',
        })
      })

    return () => controller.abort()
  }, [interviewsKey, application?._id])

  const historyLoading = Boolean(historyKey) && historyState.key !== historyKey
  const historyData = historyState.key === historyKey ? historyState.data : null
  const historyError = historyLoading ? '' : historyState.error

  const remindersKey =
    isOpen && application?._id ? `${application._id}|${reminderRefreshTick}` : null
  const [remindersState, setRemindersState] = useState({ key: null, data: [], error: '' })

  useEffect(() => {
    if (!remindersKey || !application?._id) return undefined
    const controller = new AbortController()
    const currentKey = remindersKey

    remindersApi
      .list(
        { application: application._id, tz: displayTimeZone, limit: 25 },
        { signal: controller.signal },
      )
      .then((res) => setRemindersState({ key: currentKey, data: res.data || [], error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setRemindersState({
          key: currentKey,
          data: [],
          error: err?.message || 'Unable to load reminders for this application.',
        })
      })

    return () => controller.abort()
  }, [remindersKey, application?._id, displayTimeZone])

  const appInterviewsLoading = Boolean(interviewsKey) && interviewsState.key !== interviewsKey
  const appInterviews = interviewsState.key === interviewsKey ? interviewsState.data : []
  const appInterviewsError = appInterviewsLoading ? '' : interviewsState.error

  const appRemindersLoading = Boolean(remindersKey) && remindersState.key !== remindersKey
  const appReminders = remindersState.key === remindersKey ? remindersState.data : []
  const appRemindersError = appRemindersLoading ? '' : remindersState.error

  if (!isOpen) return null

  const hasSafeUrl = isSafeHttpUrl(application?.jobUrl)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="application-detail-title"
    >
      <button
        type="button"
        aria-label="Close details backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="application-detail-title"
              className="truncate text-lg font-semibold text-slate-900"
            >
              {application?.company || 'Application Details'}
            </h2>
            {application?.role && (
              <p className="mt-0.5 truncate text-sm text-slate-600">{application.role}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-4" aria-busy="true" aria-label="Loading application details">
              <div className="flex gap-2">
                <div className="h-6 w-24 animate-pulse rounded-full bg-slate-100" />
                <div className="h-6 w-20 animate-pulse rounded-md bg-slate-100" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[0, 1, 2, 3, 4, 5].map((item) => (
                  <div key={item} className="space-y-1.5">
                    <div className="h-3 w-20 animate-pulse rounded bg-slate-100" />
                    <div className="h-4 w-32 animate-pulse rounded bg-slate-100" />
                  </div>
                ))}
              </div>
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
              <AlertCircleIcon className="mx-auto h-7 w-7 text-rose-500" />
              <p className="mt-2 text-sm font-medium text-rose-900">
                Could not load application details
              </p>
              <p className="mt-1 text-xs text-rose-700">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          ) : (
            application && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={application.status} />
                  <WorkModeBadge workMode={application.workMode} />
                  {hasSafeUrl && (
                    <a
                      href={application.jobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      Open Job Posting
                      <ExternalLinkIcon className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Location">{application.location || '—'}</DetailItem>
                  <DetailItem label="Salary / Compensation">
                    {application.salary || '—'}
                  </DetailItem>
                  <DetailItem label="Applied Date">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(application.appliedDate)}
                    </span>
                  </DetailItem>
                  <DetailItem label="Next Follow-up Date">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(application.nextFollowUpDate)}
                    </span>
                  </DetailItem>
                  <DetailItem label="Contact Name">{application.contactName || '—'}</DetailItem>
                  <DetailItem label="Contact Email">
                    {application.contactEmail ? (
                      <a
                        href={`mailto:${application.contactEmail}`}
                        className="inline-flex items-center gap-1.5 text-indigo-600 hover:underline"
                      >
                        <MailIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="break-all">{application.contactEmail}</span>
                      </a>
                    ) : (
                      '—'
                    )}
                  </DetailItem>
                  <DetailItem label="Linked Resume">
                    <div className="flex flex-wrap items-center gap-2">
                      {application.resume && typeof application.resume === 'object' ? (
                        <span className="font-medium text-indigo-700">
                          {application.resume.title} ({application.resume.versionLabel || 'v1'})
                        </span>
                      ) : (
                        <span>None linked</span>
                      )}
                      <Link
                        to={`/analyzer?applicationId=${application._id}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Analyze Resume
                      </Link>
                    </div>
                  </DetailItem>
                </dl>

                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Notes
                  </h3>
                  <div className="mt-2 rounded-xl border border-slate-200/80 bg-white p-4 text-sm leading-relaxed text-slate-700">
                    {application.notes ? (
                      <p className="whitespace-pre-wrap">{application.notes}</p>
                    ) : (
                      <p className="text-slate-400 italic">No notes added yet.</p>
                    )}
                  </div>
                </div>

                <section aria-label="Application interviews">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Interviews ({appInterviewsLoading ? '…' : appInterviews.length})
                      </h3>
                    </div>
                    {onScheduleInterview && (
                      <button
                        type="button"
                        onClick={() => onScheduleInterview(application._id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Schedule Interview
                      </button>
                    )}
                  </div>

                  {appInterviewsLoading ? (
                    <div className="mt-2 h-16 animate-pulse rounded-xl bg-slate-100" />
                  ) : appInterviewsError ? (
                    <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {appInterviewsError}
                    </p>
                  ) : appInterviews.length === 0 ? (
                    <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                      No interviews scheduled for this application yet. Scheduling an interview does
                      not automatically change the application status.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {appInterviews.map((iv) => (
                        <li
                          key={iv._id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              Round {iv.roundNumber}: {iv.title}
                            </p>
                            <p className="mt-0.5 text-slate-500 tabular-nums">
                              {iv.interviewType} ·{' '}
                              {formatInterviewDate(iv.startAt, displayTimeZone)} at{' '}
                              {formatInterviewTime(iv.startAt, displayTimeZone)} ({displayTimeZone})
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getInterviewStatusStyle(iv.status).badge}`}
                            >
                              {iv.status}
                            </span>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getInterviewOutcomeClass(iv.outcome)}`}
                            >
                              {iv.outcome}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="Application reminders">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Bell className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Reminders ({appRemindersLoading ? '…' : appReminders.length})
                      </h3>
                    </div>
                    {onAddReminder && (
                      <button
                        type="button"
                        onClick={() => onAddReminder(application._id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add Reminder
                      </button>
                    )}
                  </div>

                  {appRemindersLoading ? (
                    <div className="mt-2 h-14 animate-pulse rounded-xl bg-slate-100" />
                  ) : appRemindersError ? (
                    <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {appRemindersError}
                    </p>
                  ) : appReminders.length === 0 ? (
                    <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                      No reminders linked to this application yet.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {appReminders.map((rem) => {
                        const pStyle = getPriorityStyle(rem.priority)
                        return (
                          <li
                            key={rem._id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className={`truncate font-semibold ${rem.status === 'Completed' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                                {rem.title}
                              </p>
                              <p className="mt-0.5 text-slate-500 tabular-nums">
                                {formatInterviewDate(rem.effectiveDueAt, displayTimeZone)} at{' '}
                                {formatInterviewTime(rem.effectiveDueAt, displayTimeZone)}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${pStyle.badge}`}>
                                {rem.priority}
                              </span>
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getReminderStateBadgeClass(rem.displayState)}`}>
                                {rem.displayState}
                              </span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>

                <StatusTimeline
                  history={historyData}
                  loading={historyLoading}
                  error={historyError}
                />

                <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-400 tabular-nums">
                  <span>Added: {formatDateTime(application.createdAt)}</span>
                  <span>Updated: {formatDateTime(application.updatedAt)}</span>
                </div>
              </div>
            )
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={() => application && onDelete(application)}
            disabled={!application || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50"
          >
            <TrashIcon className="h-4 w-4" />
            Delete
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => application && onEdit(application)}
              disabled={!application || loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50"
            >
              <EditIcon className="h-4 w-4" />
              Edit
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
