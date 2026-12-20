/**
 * Shared frontend constants aligned with server/models/JobApplication.js.
 */

export const WORK_MODES = Object.freeze(['Remote', 'Hybrid', 'Onsite'])

export const APPLICATION_STATUSES = Object.freeze([
  'Saved',
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
])

export const STATUS_BADGE_STYLES = Object.freeze({
  Saved: {
    badge: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-300/70',
    dot: 'bg-slate-500',
    chartColor: '#64748b',
  },
  Applied: {
    badge: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
    dot: 'bg-blue-500',
    chartColor: '#3b82f6',
  },
  Assessment: {
    badge: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    dot: 'bg-amber-500',
    chartColor: '#f59e0b',
  },
  Interview: {
    badge: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200',
    dot: 'bg-violet-500',
    chartColor: '#7c3aed',
  },
  Offer: {
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
    dot: 'bg-emerald-500',
    chartColor: '#10b981',
  },
  Rejected: {
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
    dot: 'bg-rose-500',
    chartColor: '#f43f5e',
  },
  Withdrawn: {
    badge: 'bg-zinc-100 text-zinc-600 ring-1 ring-inset ring-zinc-300/70',
    dot: 'bg-zinc-400',
    chartColor: '#a1a1aa',
  },
})

export const WORK_MODE_BADGE_STYLES = Object.freeze({
  Remote:
    'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:ring-teal-800',
  Hybrid:
    'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800',
  Onsite:
    'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600',
})

export const getStatusBadgeStyle = (status) =>
  STATUS_BADGE_STYLES[status] || STATUS_BADGE_STYLES.Saved

export const getWorkModeBadgeClass = (workMode) =>
  WORK_MODE_BADGE_STYLES[workMode] || WORK_MODE_BADGE_STYLES.Onsite

export const SORT_OPTIONS = Object.freeze([
  { value: 'createdAt', label: 'Date added' },
  { value: 'updatedAt', label: 'Last updated' },
  { value: 'appliedDate', label: 'Applied date' },
  { value: 'nextFollowUpDate', label: 'Follow-up date' },
  { value: 'company', label: 'Company' },
  { value: 'role', label: 'Role' },
  { value: 'status', label: 'Status' },
])

