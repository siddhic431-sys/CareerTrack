/**
 * Shared reminder constants aligned with server/models/Reminder.js.
 */

export const REMINDER_TYPES = Object.freeze([
  'Application Follow-up',
  'Interview Preparation',
  'Interview Reminder',
  'Assessment Deadline',
  'Application Deadline',
  'Recruiter Follow-up',
  'Custom',
])

export const REMINDER_PRIORITIES = Object.freeze(['High', 'Medium', 'Low'])

export const REMINDER_DISPLAY_STATES = Object.freeze([
  'Overdue',
  'Due Today',
  'Upcoming',
  'Snoozed',
  'Completed',
  'Dismissed',
])

export const REMINDER_PRIORITY_STYLES = Object.freeze({
  High: {
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
    dot: 'bg-rose-500',
    label: 'High priority',
  },
  Medium: {
    badge: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    dot: 'bg-amber-500',
    label: 'Medium priority',
  },
  Low: {
    badge: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
    dot: 'bg-slate-400',
    label: 'Low priority',
  },
})

export const REMINDER_STATE_STYLES = Object.freeze({
  Overdue: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
  'Due Today': 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200',
  Upcoming: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  Snoozed: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200',
  Completed: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  Dismissed: 'bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200',
})

export const SNOOZE_PRESETS = Object.freeze([
  { id: '15m', label: 'In 15 minutes' },
  { id: '1h', label: 'In 1 hour' },
  { id: 'tomorrow', label: 'Tomorrow (9:00 AM)' },
  { id: '1w', label: 'Next week' },
  { id: 'custom', label: 'Custom date & time' },
])

export const getPriorityStyle = (priority) =>
  REMINDER_PRIORITY_STYLES[priority] || REMINDER_PRIORITY_STYLES.Medium

export const getReminderStateBadgeClass = (state) =>
  REMINDER_STATE_STYLES[state] || REMINDER_STATE_STYLES.Upcoming
