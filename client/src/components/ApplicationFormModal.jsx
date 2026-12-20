import { useEffect, useRef, useState } from 'react'
import { APPLICATION_STATUSES, WORK_MODES } from '../constants/applications'
import { resumesApi } from '../services/resumes'
import {
  EMPTY_APPLICATION_FORM,
  applicationToFormState,
  buildApplicationPayload,
  validateApplicationForm,
} from '../utils/format'
import { AlertCircleIcon, CloseIcon } from './Icons'

const inputBaseClass = (hasError) =>
  `w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 ${
    hasError
      ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus-visible:ring-rose-500/20'
      : 'border-slate-200 bg-white focus:border-indigo-500 focus-visible:ring-indigo-500/20'
  }`

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} className="mt-1 text-xs text-rose-600" role="alert">
      {message}
    </p>
  )
}

export function ApplicationFormModal({ application, initialStatus = 'Saved', onClose, onSubmit }) {
  const isEditing = Boolean(application?._id)
  const [values, setValues] = useState(() =>
    application
      ? applicationToFormState(application)
      : { ...EMPTY_APPLICATION_FORM, status: initialStatus || 'Saved' },
  )
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resumes, setResumes] = useState([])
  const companyInputRef = useRef(null)

  useEffect(() => {
    companyInputRef.current?.focus()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    resumesApi
      .list({ limit: 20, sortBy: 'uploadedAt', order: 'desc' }, { signal: controller.signal })
      .then((res) => setResumes(res.data || []))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [submitting, onClose])

  const handleChange = (field) => (event) => {
    const nextValue = event.target.value
    setValues((prev) => ({ ...prev, [field]: nextValue }))
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
    if (submitError) setSubmitError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const clientErrors = validateApplicationForm(values)
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors)
      setSubmitError('Please fix the highlighted fields before submitting.')
      return
    }

    setSubmitting(true)
    setSubmitError('')

    try {
      const payload = buildApplicationPayload(values)
      await onSubmit(payload)
    } catch (error) {
      const fieldErrors = {}
      if (Array.isArray(error?.details)) {
        for (const item of error.details) {
          if (item?.field && item?.message) {
            fieldErrors[item.field] = item.message
          }
        }
      }
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors)
      }
      setSubmitError(error?.message || 'Unable to save application. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="application-form-title"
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
            <h2 id="application-form-title" className="text-base font-semibold text-slate-900">
              {isEditing ? 'Edit Application' : 'Add Job Application'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEditing
                ? 'Update application details, status, or follow-up notes.'
                : 'Fields marked with * are required.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close form"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {submitError && (
              <div
                className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                role="alert"
              >
                <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="field-company" className="mb-1 block text-xs font-medium text-slate-700">
                  Company <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={companyInputRef}
                  id="field-company"
                  type="text"
                  maxLength={120}
                  value={values.company}
                  onChange={handleChange('company')}
                  disabled={submitting}
                  placeholder="e.g., Stripe"
                  aria-invalid={Boolean(errors.company)}
                  aria-describedby={errors.company ? 'error-company' : undefined}
                  className={inputBaseClass(Boolean(errors.company))}
                />
                <FieldError id="error-company" message={errors.company} />
              </div>

              <div>
                <label htmlFor="field-role" className="mb-1 block text-xs font-medium text-slate-700">
                  Job Role <span className="text-rose-500">*</span>
                </label>
                <input
                  id="field-role"
                  type="text"
                  maxLength={120}
                  value={values.role}
                  onChange={handleChange('role')}
                  disabled={submitting}
                  placeholder="e.g., Full-Stack Engineer"
                  aria-invalid={Boolean(errors.role)}
                  aria-describedby={errors.role ? 'error-role' : undefined}
                  className={inputBaseClass(Boolean(errors.role))}
                />
                <FieldError id="error-role" message={errors.role} />
              </div>

              <div>
                <label htmlFor="field-status" className="mb-1 block text-xs font-medium text-slate-700">
                  Application Status
                </label>
                <select
                  id="field-status"
                  value={values.status}
                  onChange={handleChange('status')}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.status)}
                  className={inputBaseClass(Boolean(errors.status))}
                >
                  {APPLICATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
                <FieldError id="error-status" message={errors.status} />
              </div>

              <div>
                <label htmlFor="field-workMode" className="mb-1 block text-xs font-medium text-slate-700">
                  Work Mode
                </label>
                <select
                  id="field-workMode"
                  value={values.workMode}
                  onChange={handleChange('workMode')}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.workMode)}
                  className={inputBaseClass(Boolean(errors.workMode))}
                >
                  {WORK_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
                <FieldError id="error-workMode" message={errors.workMode} />
              </div>

              <div>
                <label htmlFor="field-location" className="mb-1 block text-xs font-medium text-slate-700">
                  Location
                </label>
                <input
                  id="field-location"
                  type="text"
                  maxLength={120}
                  value={values.location}
                  onChange={handleChange('location')}
                  disabled={submitting}
                  placeholder="e.g., Bengaluru, India"
                  aria-invalid={Boolean(errors.location)}
                  className={inputBaseClass(Boolean(errors.location))}
                />
                <FieldError id="error-location" message={errors.location} />
              </div>

              <div>
                <label htmlFor="field-salary" className="mb-1 block text-xs font-medium text-slate-700">
                  Salary / Compensation
                </label>
                <input
                  id="field-salary"
                  type="text"
                  maxLength={80}
                  value={values.salary}
                  onChange={handleChange('salary')}
                  disabled={submitting}
                  placeholder="e.g., ₹18–24 LPA"
                  aria-invalid={Boolean(errors.salary)}
                  className={inputBaseClass(Boolean(errors.salary))}
                />
                <FieldError id="error-salary" message={errors.salary} />
              </div>

              <div>
                <label htmlFor="field-appliedDate" className="mb-1 block text-xs font-medium text-slate-700">
                  Applied Date
                </label>
                <input
                  id="field-appliedDate"
                  type="date"
                  value={values.appliedDate}
                  onChange={handleChange('appliedDate')}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.appliedDate)}
                  className={inputBaseClass(Boolean(errors.appliedDate))}
                />
                <FieldError id="error-appliedDate" message={errors.appliedDate} />
              </div>

              <div>
                <label
                  htmlFor="field-nextFollowUpDate"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Next Follow-up Date
                </label>
                <input
                  id="field-nextFollowUpDate"
                  type="date"
                  value={values.nextFollowUpDate}
                  onChange={handleChange('nextFollowUpDate')}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.nextFollowUpDate)}
                  className={inputBaseClass(Boolean(errors.nextFollowUpDate))}
                />
                <FieldError id="error-nextFollowUpDate" message={errors.nextFollowUpDate} />
              </div>
            </div>

            <div>
              <label htmlFor="field-jobUrl" className="mb-1 block text-xs font-medium text-slate-700">
                Job Posting URL
              </label>
              <input
                id="field-jobUrl"
                type="url"
                maxLength={2048}
                value={values.jobUrl}
                onChange={handleChange('jobUrl')}
                disabled={submitting}
                placeholder="https://company.com/careers/role"
                aria-invalid={Boolean(errors.jobUrl)}
                aria-describedby={errors.jobUrl ? 'error-jobUrl' : undefined}
                className={inputBaseClass(Boolean(errors.jobUrl))}
              />
              <FieldError id="error-jobUrl" message={errors.jobUrl} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-contactName"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Contact Name
                </label>
                <input
                  id="field-contactName"
                  type="text"
                  maxLength={100}
                  value={values.contactName}
                  onChange={handleChange('contactName')}
                  disabled={submitting}
                  placeholder="Recruiter or hiring manager"
                  aria-invalid={Boolean(errors.contactName)}
                  className={inputBaseClass(Boolean(errors.contactName))}
                />
                <FieldError id="error-contactName" message={errors.contactName} />
              </div>

              <div>
                <label
                  htmlFor="field-contactEmail"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Contact Email
                </label>
                <input
                  id="field-contactEmail"
                  type="email"
                  maxLength={254}
                  value={values.contactEmail}
                  onChange={handleChange('contactEmail')}
                  disabled={submitting}
                  placeholder="recruiter@company.com"
                  aria-invalid={Boolean(errors.contactEmail)}
                  aria-describedby={errors.contactEmail ? 'error-contactEmail' : undefined}
                  className={inputBaseClass(Boolean(errors.contactEmail))}
                />
                <FieldError id="error-contactEmail" message={errors.contactEmail} />
              </div>
            </div>

            <div>
              <label htmlFor="field-resume" className="mb-1 block text-xs font-medium text-slate-700">
                Linked Resume (optional)
              </label>
              <select
                id="field-resume"
                value={values.resume}
                onChange={handleChange('resume')}
                disabled={submitting}
                className={inputBaseClass(Boolean(errors.resume))}
              >
                <option value="">None</option>
                {resumes.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.title} ({r.versionLabel}){r.isDefault ? ' — Default' : ''}
                  </option>
                ))}
              </select>
              <FieldError id="error-resume" message={errors.resume} />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="field-jobDescription" className="block text-xs font-medium text-slate-700">
                  Job Description (optional, used by Resume Analyzer)
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {(values.jobDescription || '').length}/20000
                </span>
              </div>
              <textarea
                id="field-jobDescription"
                rows={3}
                maxLength={20000}
                value={values.jobDescription || ''}
                onChange={handleChange('jobDescription')}
                disabled={submitting}
                placeholder="Paste the original posting requirements separately from private notes…"
                className={`${inputBaseClass(Boolean(errors.jobDescription))} resize-y`}
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="field-notes" className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {values.notes.length}/5000
                </span>
              </div>
              <textarea
                id="field-notes"
                rows={4}
                maxLength={5000}
                value={values.notes}
                onChange={handleChange('notes')}
                disabled={submitting}
                placeholder="Interview feedback, referrals, key requirements, prep notes…"
                aria-invalid={Boolean(errors.notes)}
                aria-describedby={errors.notes ? 'error-notes' : undefined}
                className={`${inputBaseClass(Boolean(errors.notes))} resize-y`}
              />
              <FieldError id="error-notes" message={errors.notes} />
            </div>
          </div>

          <footer className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-w-[132px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {submitting && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              )}
              {submitting
                ? isEditing
                  ? 'Updating…'
                  : 'Saving…'
                : isEditing
                  ? 'Save Changes'
                  : 'Add Application'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
