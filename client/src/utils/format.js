import { APPLICATION_STATUSES, WORK_MODES } from '../constants/applications.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const EMPTY_APPLICATION_FORM = {
  company: '',
  role: '',
  location: '',
  workMode: 'Onsite',
  status: 'Saved',
  appliedDate: '',
  salary: '',
  jobUrl: '',
  contactName: '',
  contactEmail: '',
  notes: '',
  jobDescription: '',
  nextFollowUpDate: '',
  resume: '',
}

/**
 * Converts an ISO date string into YYYY-MM-DD for <input type="date">.
 */
export const toDateInputValue = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

/**
 * Formats an ISO date string for display in tables and detail views.
 */
export const formatDate = (value, fallback = '—') => {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

/**
 * Formats a full timestamp (createdAt / updatedAt) in local time.
 */
export const formatDateTime = (value, fallback = '—') => {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

/**
 * Returns true only for valid http:// or https:// URLs.
 */
export const isSafeHttpUrl = (value) => {
  if (!value || typeof value !== 'string') return false
  try {
    const parsed = new URL(value.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Maps an existing backend application document into editable form state.
 */
export const applicationToFormState = (app) => ({
  company: app?.company || '',
  role: app?.role || '',
  location: app?.location || '',
  workMode: app?.workMode || 'Onsite',
  status: app?.status || 'Saved',
  appliedDate: toDateInputValue(app?.appliedDate),
  salary: app?.salary || '',
  jobUrl: app?.jobUrl || '',
  contactName: app?.contactName || '',
  contactEmail: app?.contactEmail || '',
  notes: app?.notes || '',
  jobDescription: app?.jobDescription || '',
  nextFollowUpDate: toDateInputValue(app?.nextFollowUpDate),
  resume: app?.resume?._id || app?.resume || '',
})

/**
 * Validates form values on the client (backend remains the final authority).
 */
export const validateApplicationForm = (values) => {
  const errors = {}

  const company = values.company.trim()
  const role = values.role.trim()
  const location = values.location.trim()
  const salary = values.salary.trim()
  const jobUrl = values.jobUrl.trim()
  const contactName = values.contactName.trim()
  const contactEmail = values.contactEmail.trim()
  const notes = values.notes.trim()

  if (!company) {
    errors.company = 'Company name is required.'
  } else if (company.length > 120) {
    errors.company = 'Company name cannot exceed 120 characters.'
  }

  if (!role) {
    errors.role = 'Job role is required.'
  } else if (role.length > 120) {
    errors.role = 'Job role cannot exceed 120 characters.'
  }

  if (location.length > 120) {
    errors.location = 'Location cannot exceed 120 characters.'
  }

  if (!WORK_MODES.includes(values.workMode)) {
    errors.workMode = 'Select a valid work mode.'
  }

  if (!APPLICATION_STATUSES.includes(values.status)) {
    errors.status = 'Select a valid application status.'
  }

  if (salary.length > 80) {
    errors.salary = 'Salary cannot exceed 80 characters.'
  }

  if (jobUrl) {
    if (jobUrl.length > 2048) {
      errors.jobUrl = 'Job URL cannot exceed 2048 characters.'
    } else if (!isSafeHttpUrl(jobUrl)) {
      errors.jobUrl = 'Job URL must start with http:// or https://.'
    }
  }

  if (contactName.length > 100) {
    errors.contactName = 'Contact name cannot exceed 100 characters.'
  }

  if (contactEmail) {
    if (contactEmail.length > 254) {
      errors.contactEmail = 'Contact email cannot exceed 254 characters.'
    } else if (!EMAIL_REGEX.test(contactEmail)) {
      errors.contactEmail = 'Enter a valid email address.'
    }
  }

  if (notes.length > 5000) {
    errors.notes = 'Notes cannot exceed 5000 characters.'
  }

  return errors
}

/**
 * Prepares a clean trimmed payload matching backend schema allowlist.
 */
export const buildApplicationPayload = (values) => ({
  company: values.company.trim(),
  role: values.role.trim(),
  location: values.location.trim(),
  workMode: values.workMode,
  status: values.status,
  appliedDate: values.appliedDate || '',
  salary: values.salary.trim(),
  jobUrl: values.jobUrl.trim(),
  contactName: values.contactName.trim(),
  contactEmail: values.contactEmail.trim(),
  notes: values.notes.trim(),
  jobDescription: (values.jobDescription || '').trim(),
  nextFollowUpDate: values.nextFollowUpDate || '',
  resume: values.resume || null,
})
