import { AlertCircle, AlertTriangle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  INTERVIEW_TYPES,
  MEETING_MODES,
} from '../../constants/interviews'
import { applicationsApi } from '../../services/applications'
import { isSafeHttpUrl } from '../../utils/format'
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

function buildInitialValues(interview, defaultApplicationId, defaultDate, defaultTimeZone) {
  const tz = interview?.timezone || defaultTimeZone || getBrowserTimeZone()
  if (interview) {
    return {
      application: interview.application?._id || interview.application || '',
      title: interview.title || '',
      roundNumber: String(interview.roundNumber ?? 1),
      interviewType: interview.interviewType || 'Technical',
      date: getDateKeyInTimeZone(interview.startAt, tz),
      startTime: getTimeInputInTimeZone(interview.startAt, tz),
      endTime: getTimeInputInTimeZone(interview.endAt, tz),
      timezone: tz,
      meetingMode: interview.meetingMode || 'Online',
      meetingUrl: interview.meetingUrl || '',
      location: interview.location || '',
      interviewerName: interview.interviewerName || '',
      preparationNotes: interview.preparationNotes || '',
      notes: interview.notes || '',
    }
  }

  return {
    application: defaultApplicationId || '',
    title: '',
    roundNumber: '1',
    interviewType: 'Recruiter Screening',
    date: defaultDate || getDateKeyInTimeZone(new Date(), tz),
    startTime: '10:00',
    endTime: '11:00',
    timezone: tz,
    meetingMode: 'Online',
    meetingUrl: '',
    location: '',
    interviewerName: '',
    preparationNotes: '',
    notes: '',
  }
}

export function InterviewFormModal({
  interview,
  defaultApplicationId = '',
  defaultDate = '',
  defaultTimeZone = '',
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(interview?._id)
  const [nowMs] = useState(() => Date.now())
  const [values, setValues] = useState(() =>
    buildInitialValues(interview, defaultApplicationId, defaultDate, defaultTimeZone),
  )
  const [apps, setApps] = useState([])
  const [appsLoading, setAppsLoading] = useState(!isEditing)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const timeZones = getAvailableTimeZones(values.timezone)

  useEffect(() => {
    if (isEditing) return undefined
    const controller = new AbortController()
    applicationsApi
      .list({ limit: 100, sortBy: 'updatedAt', order: 'desc' }, { signal: controller.signal })
      .then((res) => setApps(res.data || []))
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setAppsLoading(false)
      })
    return () => controller.abort()
  }, [isEditing])

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [submitting, onClose])

  const isPastDraft = (() => {
    if (isEditing || !values.date || !values.startTime) return false
    const todayLocal = getDateKeyInTimeZone(nowMs, values.timezone)
    return values.date < todayLocal
  })()

  const handleChange = (field) => (event) => {
    const next = event.target.value
    setValues((prev) => ({ ...prev, [field]: next }))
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
    if (!isEditing && !values.application) {
      nextErrors.application = 'Select a job application.'
    }
    if (!values.title.trim()) {
      nextErrors.title = 'Interview title is required.'
    }
    const rn = Number(values.roundNumber)
    if (!Number.isInteger(rn) || rn < 1 || rn > 20) {
      nextErrors.roundNumber = 'Round must be 1–20.'
    }
    if (!values.date) nextErrors.date = 'Date is required.'
    if (!values.startTime) nextErrors.startTime = 'Start time is required.'
    if (!values.endTime) nextErrors.endTime = 'End time is required.'
    if (values.startTime && values.endTime && values.endTime <= values.startTime) {
      nextErrors.endTime = 'End time must be later than start time.'
    }
    if (values.meetingUrl.trim() && !isSafeHttpUrl(values.meetingUrl.trim())) {
      nextErrors.meetingUrl = 'Meeting URL must start with http:// or https://.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      setSubmitError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    setSubmitError('')

    const payload = {
      title: values.title.trim(),
      roundNumber: rn,
      interviewType: values.interviewType,
      date: values.date,
      startTime: values.startTime,
      endTime: values.endTime,
      timezone: values.timezone,
      meetingMode: values.meetingMode,
      meetingUrl: values.meetingMode === 'Online' ? values.meetingUrl.trim() : '',
      location: values.meetingMode === 'In Person' ? values.location.trim() : '',
      interviewerName: values.interviewerName.trim(),
      preparationNotes: values.preparationNotes.trim(),
      notes: values.notes.trim(),
    }

    if (!isEditing) {
      payload.application = values.application
    } else if (typeof interview.version === 'number') {
      payload.expectedVersion = interview.version
    }

    try {
      await onSubmit(payload)
    } catch (error) {
      if (Array.isArray(error?.details)) {
        const mapped = {}
        for (const item of error.details) {
          if (item?.field && item?.message) {
            const fieldKey = item.field === 'endAt' ? 'endTime' : item.field === 'startAt' ? 'startTime' : item.field
            mapped[fieldKey] = item.message
          }
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped)
      }
      setSubmitError(error?.message || 'Unable to save interview.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interview-form-title"
    >
      <button
        type="button"
        aria-label="Close modal backdrop"
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="interview-form-title" className="text-base font-semibold text-slate-900">
              {isEditing ? 'Edit / Reschedule Interview' : 'Schedule Interview'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Times are converted accurately from the selected IANA timezone to UTC.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close interview form"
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
                <span>This date is in the past. You can still save it as a historical interview record.</span>
              </div>
            )}

            {!isEditing && (
              <div>
                <label htmlFor="int-app" className="mb-1 block text-xs font-medium text-slate-700">
                  Job Application <span className="text-rose-500">*</span>
                </label>
                <select
                  id="int-app"
                  value={values.application}
                  onChange={handleChange('application')}
                  disabled={submitting || appsLoading || Boolean(defaultApplicationId)}
                  className={inputClass(Boolean(errors.application))}
                >
                  <option value="">
                    {appsLoading ? 'Loading your applications…' : 'Select an application'}
                  </option>
                  {apps.map((app) => (
                    <option key={app._id} value={app._id}>
                      {app.company} — {app.role}
                    </option>
                  ))}
                </select>
                {errors.application && <p className="mt-1 text-xs text-rose-600">{errors.application}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="int-title" className="mb-1 block text-xs font-medium text-slate-700">
                  Interview Title <span className="text-rose-500">*</span>
                </label>
                <input
                  id="int-title"
                  type="text"
                  maxLength={120}
                  value={values.title}
                  onChange={handleChange('title')}
                  disabled={submitting}
                  placeholder="e.g., Frontend Technical Round"
                  className={inputClass(Boolean(errors.title))}
                />
                {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
              </div>

              <div>
                <label htmlFor="int-round" className="mb-1 block text-xs font-medium text-slate-700">
                  Round #
                </label>
                <input
                  id="int-round"
                  type="number"
                  min={1}
                  max={20}
                  value={values.roundNumber}
                  onChange={handleChange('roundNumber')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.roundNumber))}
                />
                {errors.roundNumber && <p className="mt-1 text-xs text-rose-600">{errors.roundNumber}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="int-type" className="mb-1 block text-xs font-medium text-slate-700">
                  Interview Type
                </label>
                <select
                  id="int-type"
                  value={values.interviewType}
                  onChange={handleChange('interviewType')}
                  disabled={submitting}
                  className={inputClass(false)}
                >
                  {INTERVIEW_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="int-tz" className="mb-1 block text-xs font-medium text-slate-700">
                  Timezone
                </label>
                <select
                  id="int-tz"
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="int-date" className="mb-1 block text-xs font-medium text-slate-700">
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  id="int-date"
                  type="date"
                  value={values.date}
                  onChange={handleChange('date')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.date))}
                />
                {errors.date && <p className="mt-1 text-xs text-rose-600">{errors.date}</p>}
              </div>

              <div>
                <label htmlFor="int-start" className="mb-1 block text-xs font-medium text-slate-700">
                  Start Time <span className="text-rose-500">*</span>
                </label>
                <input
                  id="int-start"
                  type="time"
                  value={values.startTime}
                  onChange={handleChange('startTime')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.startTime))}
                />
                {errors.startTime && <p className="mt-1 text-xs text-rose-600">{errors.startTime}</p>}
              </div>

              <div>
                <label htmlFor="int-end" className="mb-1 block text-xs font-medium text-slate-700">
                  End Time <span className="text-rose-500">*</span>
                </label>
                <input
                  id="int-end"
                  type="time"
                  value={values.endTime}
                  onChange={handleChange('endTime')}
                  disabled={submitting}
                  className={inputClass(Boolean(errors.endTime))}
                />
                {errors.endTime && <p className="mt-1 text-xs text-rose-600">{errors.endTime}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="int-mode" className="mb-1 block text-xs font-medium text-slate-700">
                  Meeting Mode
                </label>
                <select
                  id="int-mode"
                  value={values.meetingMode}
                  onChange={handleChange('meetingMode')}
                  disabled={submitting}
                  className={inputClass(false)}
                >
                  {MEETING_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="int-interviewer" className="mb-1 block text-xs font-medium text-slate-700">
                  Interviewer Name
                </label>
                <input
                  id="int-interviewer"
                  type="text"
                  maxLength={120}
                  value={values.interviewerName}
                  onChange={handleChange('interviewerName')}
                  disabled={submitting}
                  placeholder="Optional"
                  className={inputClass(false)}
                />
              </div>
            </div>

            {values.meetingMode === 'Online' && (
              <div>
                <label htmlFor="int-url" className="mb-1 block text-xs font-medium text-slate-700">
                  Meeting URL (http/https only)
                </label>
                <input
                  id="int-url"
                  type="url"
                  maxLength={2048}
                  value={values.meetingUrl}
                  onChange={handleChange('meetingUrl')}
                  disabled={submitting}
                  placeholder="https://meet.google.com/..."
                  className={inputClass(Boolean(errors.meetingUrl))}
                />
                {errors.meetingUrl && <p className="mt-1 text-xs text-rose-600">{errors.meetingUrl}</p>}
              </div>
            )}

            {values.meetingMode === 'In Person' && (
              <div>
                <label htmlFor="int-location" className="mb-1 block text-xs font-medium text-slate-700">
                  Physical Location
                </label>
                <input
                  id="int-location"
                  type="text"
                  maxLength={200}
                  value={values.location}
                  onChange={handleChange('location')}
                  disabled={submitting}
                  placeholder="Office address or room"
                  className={inputClass(false)}
                />
              </div>
            )}

            <div>
              <label htmlFor="int-prep" className="mb-1 block text-xs font-medium text-slate-700">
                Preparation Notes
              </label>
              <textarea
                id="int-prep"
                rows={3}
                maxLength={4000}
                value={values.preparationNotes}
                onChange={handleChange('preparationNotes')}
                disabled={submitting}
                placeholder="Topics to revise, questions to ask, documents needed…"
                className={`${inputClass(false)} resize-y`}
              />
            </div>

            <div>
              <label htmlFor="int-notes" className="mb-1 block text-xs font-medium text-slate-700">
                Additional Notes
              </label>
              <textarea
                id="int-notes"
                rows={2}
                maxLength={4000}
                value={values.notes}
                onChange={handleChange('notes')}
                disabled={submitting}
                placeholder="Optional feedback or post-interview summary"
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
              className="inline-flex min-w-[140px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              )}
              {submitting ? 'Saving…' : isEditing ? 'Save Changes' : 'Schedule'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
