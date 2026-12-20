/**
 * Shared interview constants aligned with server/models/Interview.js.
 */

export const INTERVIEW_TYPES = Object.freeze([
  'Recruiter Screening',
  'Technical',
  'Coding Assessment',
  'HR',
  'Managerial',
  'Behavioral',
  'System Design',
  'Final Round',
  'Other',
])

export const INTERVIEW_STATUSES = Object.freeze(['Scheduled', 'Completed', 'Cancelled'])

export const INTERVIEW_OUTCOMES = Object.freeze(['Pending', 'Passed', 'Failed', 'No Response'])

export const MEETING_MODES = Object.freeze(['Online', 'In Person', 'Phone'])

export const INTERVIEW_STATUS_STYLES = Object.freeze({
  Scheduled: {
    badge: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200',
    event: 'border-indigo-200 bg-indigo-50 text-indigo-900 hover:bg-indigo-100/80',
    dot: 'bg-indigo-500',
  },
  Completed: {
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
    event: 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80',
    dot: 'bg-emerald-500',
  },
  Cancelled: {
    badge: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
    event: 'border-slate-200 bg-slate-100 text-slate-500 line-through',
    dot: 'bg-slate-400',
  },
})

export const INTERVIEW_OUTCOME_STYLES = Object.freeze({
  Pending: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
  Passed: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  Failed: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
  'No Response': 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
})

export const COMMON_TIMEZONES = Object.freeze([
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
])

export const getInterviewStatusStyle = (status) =>
  INTERVIEW_STATUS_STYLES[status] || INTERVIEW_STATUS_STYLES.Scheduled

export const getInterviewOutcomeClass = (outcome) =>
  INTERVIEW_OUTCOME_STYLES[outcome] || INTERVIEW_OUTCOME_STYLES.Pending
