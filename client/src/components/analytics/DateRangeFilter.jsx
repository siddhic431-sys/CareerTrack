import { Calendar } from 'lucide-react'
import { useState } from 'react'

const PRESET_RANGES = [
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom' },
]

export function DateRangeFilter({ range, customStart, customEnd, onSelectRange, onApplyCustom }) {
  const [draftStart, setDraftStart] = useState(customStart || '')
  const [draftEnd, setDraftEnd] = useState(customEnd || '')
  const [error, setError] = useState('')

  const handleApply = (event) => {
    event.preventDefault()
    if (!draftStart || !draftEnd) {
      setError('Select both start and end dates.')
      return
    }
    if (draftStart > draftEnd) {
      setError('End date must be on or after start date.')
      return
    }
    setError('')
    onApplyCustom(draftStart, draftEnd)
  }

  return (
    <section
      aria-label="Analytics date range filter"
      className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range presets">
          {PRESET_RANGES.map((preset) => {
            const active = range === preset.key
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => {
                  setError('')
                  onSelectRange(preset.key)
                }}
                aria-pressed={active}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>

        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span>Based on applied date (fallback: date added) · UTC</span>
        </p>
      </div>

      {range === 'custom' && (
        <form
          onSubmit={handleApply}
          className="mt-3 flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1 sm:max-w-[190px]">
            <label htmlFor="analytics-start" className="mb-1 block text-xs font-medium text-slate-600">
              Start date
            </label>
            <input
              id="analytics-start"
              type="date"
              value={draftStart}
              onChange={(e) => {
                setDraftStart(e.target.value)
                setError('')
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            />
          </div>
          <div className="flex-1 sm:max-w-[190px]">
            <label htmlFor="analytics-end" className="mb-1 block text-xs font-medium text-slate-600">
              End date
            </label>
            <input
              id="analytics-end"
              type="date"
              value={draftEnd}
              onChange={(e) => {
                setDraftEnd(e.target.value)
                setError('')
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            Apply range
          </button>
          {error && (
            <p className="text-xs text-rose-600 sm:pb-2" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  )
}
