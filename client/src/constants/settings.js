export const AVATAR_COLOR_OPTIONS = Object.freeze([
  { id: 'indigo', label: 'Indigo', bg: 'bg-indigo-600', text: 'text-white', ring: 'ring-indigo-300' },
  { id: 'violet', label: 'Violet', bg: 'bg-violet-600', text: 'text-white', ring: 'ring-violet-300' },
  { id: 'blue', label: 'Blue', bg: 'bg-blue-600', text: 'text-white', ring: 'ring-blue-300' },
  { id: 'emerald', label: 'Emerald', bg: 'bg-emerald-600', text: 'text-white', ring: 'ring-emerald-300' },
  { id: 'teal', label: 'Teal', bg: 'bg-teal-600', text: 'text-white', ring: 'ring-teal-300' },
  { id: 'amber', label: 'Amber', bg: 'bg-amber-600', text: 'text-white', ring: 'ring-amber-300' },
  { id: 'rose', label: 'Rose', bg: 'bg-rose-600', text: 'text-white', ring: 'ring-rose-300' },
  { id: 'slate', label: 'Slate', bg: 'bg-slate-700', text: 'text-white', ring: 'ring-slate-400' },
])

export const EXPERIENCE_LEVELS = Object.freeze([
  { value: '', label: 'Not specified' },
  { value: 'Intern', label: 'Intern' },
  { value: 'Entry', label: 'Entry Level' },
  { value: 'Mid', label: 'Mid Level' },
  { value: 'Senior', label: 'Senior' },
  { value: 'Lead', label: 'Lead / Staff' },
  { value: 'Executive', label: 'Director / Executive' },
])

export const WORK_MODE_OPTIONS = Object.freeze(['Remote', 'Hybrid', 'Onsite'])

export const EMPLOYMENT_TYPE_OPTIONS = Object.freeze([
  'Full-time',
  'Part-time',
  'Contract',
  'Internship',
  'Freelance',
])

export const TIME_FORMAT_OPTIONS = Object.freeze([
  { value: '12h', label: '12-hour (e.g., 2:30 PM)' },
  { value: '24h', label: '24-hour (e.g., 14:30)' },
])

export const DATE_FORMAT_OPTIONS = Object.freeze([
  { value: 'MMM d, yyyy', label: 'Dec 20, 2026 (MMM d, yyyy)' },
  { value: 'dd/MM/yyyy', label: '20/12/2026 (dd/MM/yyyy)' },
  { value: 'MM/dd/yyyy', label: '12/20/2026 (MM/dd/yyyy)' },
  { value: 'yyyy-MM-dd', label: '2026-12-20 (yyyy-MM-dd)' },
])

export const PREP_LEAD_OPTIONS = Object.freeze([
  { value: 360, label: '6 hours before' },
  { value: 720, label: '12 hours before' },
  { value: 1440, label: '24 hours before (default)' },
  { value: 2880, label: '48 hours before' },
  { value: 4320, label: '72 hours before' },
])

export const REMINDER_LEAD_OPTIONS = Object.freeze([
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before (default)' },
  { value: 120, label: '2 hours before' },
  { value: 180, label: '3 hours before' },
])

export const ACCOUNT_DELETE_PHRASE = 'DELETE MY ACCOUNT'

export const getAvatarColorStyle = (colorId) =>
  AVATAR_COLOR_OPTIONS.find((c) => c.id === colorId) || AVATAR_COLOR_OPTIONS[0]

export const getUserInitials = (name) => {
  if (!name || typeof name !== 'string') return '?'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
