import { AlertCircle, AlertTriangle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { REMINDER_PRIORITIES, REMINDER_TYPES } from '../../constants/reminders'
import { applicationsApi } from '../../services/applications'
import { interviewsApi } from '../../services/interviews'
import {
  getAvailableTimeZones,
  getBrowserTimeZone,
  getDateKeyInTimeZone,
  getTimeInputInTimeZone,
} from '../../utils/timezone'

const inputClass = (hasError) =>
  `w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 ${
    hasError
      ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus-visible:ring-rose-500/20'
      : 'border-slate-200 bg-white focus:border-indigo-500 focus-visible:ring-indigo-500/20'
  }`

function buildInitialValues({ reminder, prefill, defaultApplicationId, defaultInterviewId, defaultTimeZone, nowMs }) {
  const tz = reminder?.timezone || prefill?.timezone || defaultTimeZone || getBrowserTimeZone()
  if (reminder) {
    return {
      title: reminder.title || '',
      description: reminder.description || '',
      type: reminder.type || 'Custom',
      priority: reminder.priority || 'Medium',
      date: getDateKeyInTimeZone(reminder.dueAt, tz),
      time: getTimeInputInTimeZone(reminder.dueAt, tz),
      timezone: tz,
      application: reminder.application?._id || reminder.application || '',
      interview: reminder.interview?._id || reminder.interview || '',
    }
  }

  return {
    title: prefill?.title || '',
    description: prefill?.description || '',
    type: prefill?.type || (defaultInterviewId ? 'Interview Preparation' : defaultApplicationId ? 'Application Follow-up' : 'Custom'),
    priority: prefill?.priority || 'Medium',
    date: prefill?.date || getDateKeyInTimeZone(nowMs, tz),
    time: prefill?.time || '09:00',
    timezone: tz,
    application: prefill?.application || defaultApplicationId || '',
    interview: prefill?.interview || defaultInterviewId || '',
  }
}

export function ReminderFormModal({
  reminder = null,
  prefill = null,
  defaultApplicationId = '',
  defaultInterviewId = '',
  defaultTimeZone = '',
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(reminder?._id)
  const [nowMs] = useState(() => Date.now())
  const [values, setValues] = useState(() =>
    buildInitialValues({
      reminder,
      prefill,
      defaultApplicationId,
      defaultInterviewId,
      defaultTimeZone,
      nowMs,
    }),
  )
  const [apps, setApps] = useState([])
  const [interviews, setInterviews] = useState([])
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const timeZones = getAvailableTimeZones(values.timezone)

  useEffect(() => {
    const controller = new AbortController()
    applicationsApi
      .list({ limit: 100, sortBy: 'updatedAt', order: 'desc' }, { signal: controller.signal })
      .then((res) => setApps(res.data || []))
      .catch(() => {})
    interviewsApi
      .list({ limit: 100 }, { signal: controller.signal })
      .then((res) => setInterviews(res.data || []))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [submitting, onClose])

  const filteredInterviews = values.application
    ? interviews.filter(
        (iv) => String(iv.application?._id || iv.application) === String(values.application),
      )
    : interviews

  const todayLocal = getDateKeyInTimeZone(nowMs, values.timezone)
  const isPastDraft = !isEditing && Boolean(values.date) && values.date < todayLocal

  const handleChange = (field) => (event) => {
    const next = event.target.value
    setValues((prev) => {
      const updated = { ...prev, [field]: next }
      // Keep linked interview consistent when changing application
      if (field === 'application' && updated.interview) {
        const match = interviews.find((iv) => iv._id === updated.interview)
        if (match && next && String(match.application?._id || match.application) !== String(next)) {
          updated.interview = ''
        }
      }
      if (field === 'interview' && next) {
        const match = interviews.find((iv) => iv._id === next)
        const appId = match?.application?._id || match?.application
        if (appId) updated.application = String(appId)
      }
      return updated
    })
    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev }
        delete copy[field]
        return copy
      })
    }
    if (submitError) setSubmitError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const nextErrors = {}
    if (!values.title.trim()) nextErrors.title = 'Reminder title is required.'
    if (!values.date) nextErrors.date = 'Due date is required.'
    if (!values.time) nextErrors.time = 'Due time is required.'

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      setSubmitError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    setSubmitError('')

    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      type: values.type,
      priority: values.priority,
      date: values.date,
      time: values.time,
      timezone: values.timezone,
      application: values.application || null,
      interview: values.interview || null,
    }

    if (!isEditing && prefill?.source === 'suggestion') {
      payload.source = 'suggestion'
    }
    if (isEditing && typeof reminder.version === 'number') {
      payload.expectedVersion = reminder.version
    }

    try {
      await onSubmit(payload)
    } catch (error) {
      if (Array.isArray(error?.details)) {
        const mapped = {}
        for (const item of error.details) {
          if (item?.field && item?.message) mapped[item.field] = item.message
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped)
      }
      setSubmitError(error?.message || 'Unable to save reminder.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-form-title"
    >
      <button
        type="button"
        aria-label="Close reminder backdrop"
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="reminder-form-title" className="text-base font-semibold text-slate-900">
              {isEditing ? 'Edit Reminder' : 'New Reminder'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Create standalone reminders or link them to an application or interview.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close reminder form"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {submitError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            {isPastDraft && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900" role="status">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>This date is in the past. The reminder will appear as Overdue.</span>
              </div>
            )}

            <div>
              <label htmlFor="rem-title" className="mb-1 block text-xs font-medium text-slate-700">
                Title <span className="text-rose-500">*</span>
              </label>
              <input
                id="rem-title"
                type="text"
                maxLength={140}
                value={values.title}
                onChange={handleChange('title')}
                disabled={submitting}
                placeholder="e.g., Send thank-you note to hiring manager"
                className={inputClass(Boolean(errors.title))}
              />
              {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rem-type" className="mb-1 block text-xs font-medium text-slate-700">
                  Type
                </label>
                <select
                  id="rem-type"
                  value={values.type}
                  onChange={handleChange('type')}
                  disabled={submitting}
                  className={inputClass(false)}
                >
                  {REMINDER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rem-priority" className="mb-1 block text-xs font-medium text-slate-700">
                  Priority
                </label>
                <select
                  id="rem-priority"
                  value={values.priority}
                  onChange={handleChange('priority')}
                  disabled={submitting}
                  className={inputClass(false)}
                >
                  {REMINDER_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="rem-date" className="mb-1 block text-xs font-medium text-slate-700">
                  Due Date <span className="text-rose-500">*</span>
                </label>
                <input
                  id="rem-date"
                  type="date"
                  value={values.date}
                  onChange={handleChange('date')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.date))}
                />
                {errors.date && <p className="mt-1 text-xs text-rose-600">{errors.date}</p>}
              </div>
              <div>
                <label htmlFor="rem-time" className="mb-1 block text-xs font-medium text-slate-700">
                  Due Time <span className="text-rose-500">*</span>
                </label>
                <input
                  id="rem-time"
                  type="time"
                  value={values.time}
                  onChange={handleChange('time')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.time))}
                />
                {errors.time && <p className="mt-1 text-xs text-rose-600">{errors.time}</p>}
              </div>
              <div>
                <label htmlFor="rem-tz" className="mb-1 block text-xs font-medium text-slate-700">
                  Timezone
                </label>
                <select
                  id="rem-tz"
                  value={values.timezone}
                  onChange={handleChange('timezone')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.timezone))}
                >
                  {timeZones.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rem-app" className="mb-1 block text-xs font-medium text-slate-700">
                  Linked Application (optional)
                </label>
                <select
                  id="rem-app"
                  value={values.application}
                  onChange={handleChange('application')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.application))}
                >
                  <option value="">Standalone (none)</option>
                  {apps.map((app) => (
                    <option key={app._id} value={app._id}>
                      {app.company} — {app.role}
                    </option>
                  ))}
                </select>
                {errors.application && <p className="mt-1 text-xs text-rose-600">{errors.application}</p>}
              </div>
              <div>
                <label htmlFor="rem-iv" className="mb-1 block text-xs font-medium text-slate-700">
                  Linked Interview (optional)
                </label>
                <select
                  id="rem-iv"
                  value={values.interview}
                  onChange={handleChange('interview')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.interview))}
                >
                  <option value="">None</option>
                  {filteredInterviews.map((iv) => (
                    <option key={iv._id} value={iv._id}>
                      Round {iv.roundNumber}: {iv.title}
                    </option>
                  ))}
                </select>
                {errors.interview && <p className="mt-1 text-xs text-rose-600">{errors.interview}</p>}
              </div>
            </div>

            <div>
              <label htmlFor="rem-desc" className="mb-1 block text-xs font-medium text-slate-700">
                Description / Notes
              </label>
              <textarea
                id="rem-desc"
                rows={3}
                maxLength={2000}
                value={values.description}
                onChange={handleChange('description')}
                disabled={submitting}
                placeholder="Optional context or checklist…"
                className={`${inputClass(false)} resize-y`}
              />
            </div>
          </div>

          <footer className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-w-[130px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              )}
              {submitting ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Reminder'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
