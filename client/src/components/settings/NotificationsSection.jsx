import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { PREP_LEAD_OPTIONS, REMINDER_LEAD_OPTIONS } from '../../constants/settings'

export function NotificationsSection({ user, onSave }) {
  const initial = user?.notificationPreferences || {}
  const [prefs, setPrefs] = useState({
    applicationFollowUps: initial.applicationFollowUps ?? true,
    interviewPrep: initial.interviewPrep ?? true,
    interviewReminders: initial.interviewReminders ?? true,
    customReminders: initial.customReminders ?? true,
    interviewPrepLeadMinutes: initial.interviewPrepLeadMinutes ?? 1440,
    interviewReminderLeadMinutes: initial.interviewReminderLeadMinutes ?? 60,
  })
  const [status, setStatus] = useState({ type: '', message: '' })
  const [saving, setSaving] = useState(false)

  const toggle = (key) => setPrefs((prev) => ({ ...prev, [key]: !prev[key] }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setStatus({ type: '', message: '' })
    try {
      await onSave({ notificationPreferences: prefs })
      setStatus({
        type: 'success',
        message: 'Notification preferences saved. Pending interview reminders updated where lead times changed.',
      })
    } catch (err) {
      setStatus({ type: 'error', message: err?.message || 'Unable to save notification preferences.' })
    } finally {
      setSaving(false)
    }
  }

  const toggles = [
    ['applicationFollowUps', 'Application follow-up notifications', 'In-app alerts for scheduled application follow-ups.'],
    ['interviewPrep', 'Interview preparation notifications', 'In-app alerts before interviews to review notes and topics.'],
    ['interviewReminders', 'Upcoming interview notifications', 'Short-notice reminders right before scheduled interviews begin.'],
    ['customReminders', 'Custom reminder notifications', 'In-app alerts for standalone and suggested reminders.'],
  ]

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
        <p className="text-xs text-slate-500">
          In-app notifications only. Disabling a category stops new alerts without deleting your reminders.
        </p>
      </div>

      {status.message && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            status.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {status.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {status.message}
        </div>
      )}

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
        {toggles.map(([key, title, desc]) => (
          <label
            key={key}
            className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5 hover:bg-slate-50/70"
          >
            <div>
              <p className="text-sm font-medium text-slate-900">{title}</p>
              <p className="text-xs text-slate-500">{desc}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={() => toggle(key)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="np-prep-lead" className="mb-1 block text-xs font-medium text-slate-700">
            Interview Preparation Lead Time
          </label>
          <select
            id="np-prep-lead"
            value={prefs.interviewPrepLeadMinutes}
            onChange={(e) =>
              setPrefs((prev) => ({ ...prev, interviewPrepLeadMinutes: Number(e.target.value) }))
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {PREP_LEAD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="np-rem-lead" className="mb-1 block text-xs font-medium text-slate-700">
            Interview Reminder Lead Time
          </label>
          <select
            id="np-rem-lead"
            value={prefs.interviewReminderLeadMinutes}
            onChange={(e) =>
              setPrefs((prev) => ({ ...prev, interviewReminderLeadMinutes: Number(e.target.value) }))
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {REMINDER_LEAD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-w-[150px] items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
      </div>
    </form>
  )
}
