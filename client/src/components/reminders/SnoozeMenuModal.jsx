import { Clock, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SNOOZE_PRESETS } from '../../constants/reminders'
import { getDateKeyInTimeZone } from '../../utils/timezone'

export function SnoozeModal({ reminder, displayTimeZone, busy = false, onClose, onConfirm }) {
  const [preset, setPreset] = useState('1h')
  const [nowMs] = useState(() => Date.now())
  const [customDate, setCustomDate] = useState(() => getDateKeyInTimeZone(nowMs + 86400000, displayTimeZone))
  const [customTime, setCustomTime] = useState('09:00')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  if (!reminder) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    try {
      await onConfirm({
        preset,
        customDate: preset === 'custom' ? customDate : undefined,
        customTime: preset === 'custom' ? customTime : undefined,
        timezone: displayTimeZone,
        expectedVersion: reminder.version ?? 0,
      })
    } catch (err) {
      setError(err?.message || 'Unable to snooze reminder.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snooze-modal-title"
    >
      <button
        type="button"
        aria-label="Close snooze backdrop"
        onClick={() => !busy && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-violet-600" aria-hidden="true" />
            <h2 id="snooze-modal-title" className="text-sm font-semibold text-slate-900">
              Snooze Reminder
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close snooze dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="space-y-3 p-5">
          <p className="truncate text-xs text-slate-600">{reminder.title}</p>
          <p className="text-[11px] text-slate-400">
            Snoozing keeps the original due date intact while postponing the active reminder time.
            Tomorrow defaults to 9:00 AM ({displayTimeZone}).
          </p>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
              {error}
            </p>
          )}

          <div className="space-y-1.5">
            {SNOOZE_PRESETS.map((opt) => (
              <label
                key={opt.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  preset === opt.id
                    ? 'border-violet-300 bg-violet-50 text-violet-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="snooze-preset"
                  value={opt.id}
                  checked={preset === opt.id}
                  onChange={() => setPreset(opt.id)}
                  className="text-violet-600 focus:ring-violet-500"
                />
                {opt.label}
              </label>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label htmlFor="snooze-date" className="mb-1 block text-[11px] font-medium text-slate-600">
                  Date
                </label>
                <input
                  id="snooze-date"
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="snooze-time" className="mb-1 block text-[11px] font-medium text-slate-600">
                  Time
                </label>
                <input
                  id="snooze-time"
                  type="time"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {busy ? 'Snoozing…' : 'Snooze'}
          </button>
        </footer>
      </form>
    </div>
  )
}
