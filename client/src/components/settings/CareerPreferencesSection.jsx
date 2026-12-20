import { AlertCircle, CheckCircle2, Plus, X } from 'lucide-react'
import { useState } from 'react'
import {
  DATE_FORMAT_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TIME_FORMAT_OPTIONS,
  WORK_MODE_OPTIONS,
} from '../../constants/settings'
import { getAvailableTimeZones } from '../../utils/timezone'

function TagInput({ id, label, values, onChange, placeholder }) {
  const [draft, setDraft] = useState('')

  const addTag = () => {
    const clean = draft.trim()
    if (!clean || values.includes(clean) || values.length >= 15) return
    onChange([...values, clean])
    setDraft('')
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-700">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addTag()
            }
          }}
          placeholder={placeholder}
          className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={addTag}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add
        </button>
      </div>
      {values.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200/80"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() => onChange(values.filter((v) => v !== tag))}
                className="text-indigo-400 hover:text-indigo-700"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function CareerPreferencesSection({ user, onSave }) {
  const [weeklyGoal, setWeeklyGoal] = useState(String(user?.weeklyGoal ?? 10))
  const [targetRoles, setTargetRoles] = useState(user?.targetRoles || [])
  const [preferredIndustries, setPreferredIndustries] = useState(user?.preferredIndustries || [])
  const [preferredLocations, setPreferredLocations] = useState(user?.preferredLocations || [])
  const [preferredWorkModes, setPreferredWorkModes] = useState(user?.preferredWorkModes || [])
  const [preferredEmploymentTypes, setPreferredEmploymentTypes] = useState(
    user?.preferredEmploymentTypes || [],
  )
  const [timezone, setTimezone] = useState(user?.timezone || 'UTC')
  const [timeFormat, setTimeFormat] = useState(user?.timeFormat || '12h')
  const [dateFormat, setDateFormat] = useState(user?.dateFormat || 'MMM d, yyyy')
  const [status, setStatus] = useState({ type: '', message: '' })
  const [saving, setSaving] = useState(false)

  const timeZones = getAvailableTimeZones(timezone)

  const toggleItem = (list, setter, item) => {
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return

    const goalNum = Number(weeklyGoal)
    if (!Number.isInteger(goalNum) || goalNum < 1 || goalNum > 100) {
      setStatus({ type: 'error', message: 'Weekly goal must be a whole number between 1 and 100.' })
      return
    }

    setSaving(true)
    setStatus({ type: '', message: '' })
    try {
      await onSave({
        weeklyGoal: goalNum,
        targetRoles,
        preferredIndustries,
        preferredLocations,
        preferredWorkModes,
        preferredEmploymentTypes,
        timezone,
        timeFormat,
        dateFormat,
      })
      setStatus({
        type: 'success',
        message: 'Career & regional preferences saved. Pending follow-up reminders updated if timezone changed.',
      })
    } catch (err) {
      setStatus({ type: 'error', message: err?.message || 'Unable to save preferences.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-semibold text-slate-900">Career &amp; Regional Preferences</h2>
        <p className="text-xs text-slate-500">
          Preferences guide goals and scheduling defaults without modifying existing applications.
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

      <div className="max-w-xs">
        <label htmlFor="pref-goal" className="mb-1 block text-xs font-medium text-slate-700">
          Weekly Application Goal (1–100)
        </label>
        <input
          id="pref-goal"
          type="number"
          min={1}
          max={100}
          value={weeklyGoal}
          onChange={(e) => setWeeklyGoal(e.target.value)}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
        />
        <p className="mt-1 text-[11px] text-slate-400">
          Shared single source of truth across Dashboard and Analytics.
        </p>
      </div>

      <div className="space-y-4">
        <TagInput
          id="pref-roles"
          label="Target Roles"
          values={targetRoles}
          onChange={setTargetRoles}
          placeholder="e.g., Frontend Engineer"
        />
        <TagInput
          id="pref-industries"
          label="Preferred Industries"
          values={preferredIndustries}
          onChange={setPreferredIndustries}
          placeholder="e.g., FinTech, Developer Tools"
        />
        <TagInput
          id="pref-locations"
          label="Preferred Locations"
          values={preferredLocations}
          onChange={setPreferredLocations}
          placeholder="e.g., Remote India, Bengaluru"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <fieldset>
          <legend className="mb-2 text-xs font-medium text-slate-700">Preferred Work Modes</legend>
          <div className="flex flex-wrap gap-2">
            {WORK_MODE_OPTIONS.map((mode) => {
              const checked = preferredWorkModes.includes(mode)
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleItem(preferredWorkModes, setPreferredWorkModes, mode)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    checked
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {mode}
                </button>
              )
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-xs font-medium text-slate-700">Employment Types</legend>
          <div className="flex flex-wrap gap-2">
            {EMPLOYMENT_TYPE_OPTIONS.map((type) => {
              const checked = preferredEmploymentTypes.includes(type)
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={checked}
                  onClick={() =>
                    toggleItem(preferredEmploymentTypes, setPreferredEmploymentTypes, type)
                  }
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    checked
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {type}
                </button>
              )
            })}
          </div>
        </fieldset>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
        <div>
          <label htmlFor="pref-tz" className="mb-1 block text-xs font-medium text-slate-700">
            Default Timezone (IANA)
          </label>
          <select
            id="pref-tz"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {timeZones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-slate-400">
            Date-only follow-ups anchor to 9:00 AM in this timezone. Analytics stays UTC.
          </p>
        </div>

        <div>
          <label htmlFor="pref-time-fmt" className="mb-1 block text-xs font-medium text-slate-700">
            Time Format
          </label>
          <select
            id="pref-time-fmt"
            value={timeFormat}
            onChange={(e) => setTimeFormat(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {TIME_FORMAT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="pref-date-fmt" className="mb-1 block text-xs font-medium text-slate-700">
            Date Format
          </label>
          <select
            id="pref-date-fmt"
            value={dateFormat}
            onChange={(e) => setDateFormat(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {DATE_FORMAT_OPTIONS.map((opt) => (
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
