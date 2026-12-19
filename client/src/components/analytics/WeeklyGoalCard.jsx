import { Check, Pencil, Target, X } from 'lucide-react'
import { useState } from 'react'

export function WeeklyGoalCard({ weeklyGoal, loading, onSaveGoal }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleStartEdit = () => {
    setDraft(String(weeklyGoal?.goal ?? 10))
    setError('')
    setEditing(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const parsed = Number(draft.trim())
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      setError('Enter a whole number between 1 and 100.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSaveGoal(parsed)
      setEditing(false)
    } catch (err) {
      setError(err?.message || 'Unable to update weekly goal.')
    } finally {
      setSaving(false)
    }
  }

  const goal = weeklyGoal?.goal ?? 10
  const count = weeklyGoal?.currentWeekCount ?? 0
  const remaining = weeklyGoal?.remaining ?? Math.max(0, goal - count)
  const percent = weeklyGoal?.percent ?? 0
  const rawPercent = weeklyGoal?.rawPercent ?? percent
  const met = remaining === 0

  return (
    <section
      aria-label="Weekly application goal"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              met ? 'bg-emerald-50 text-emerald-600' : 'bg-indigo-50 text-indigo-600'
            }`}
          >
            <Target className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Weekly Application Goal</h2>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Current week (Mon–Sun UTC)
              {weeklyGoal?.weekStart ? ` · ${weeklyGoal.weekStart} → ${weeklyGoal.weekEnd}` : ''}
            </p>
          </div>
        </div>

        {!editing && !loading && (
          <button
            type="button"
            onClick={handleStartEdit}
            aria-label="Edit weekly goal"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            Edit
          </button>
        )}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          <div className="h-7 w-28 animate-pulse rounded bg-slate-100" />
          <div className="h-2.5 w-full animate-pulse rounded-full bg-slate-100" />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {count} <span className="text-sm font-normal text-slate-500">/ {goal}</span>
            </p>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                met
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200'
                  : 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200'
              }`}
            >
              {rawPercent}%
            </span>
          </div>

          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Weekly application goal progress"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                met ? 'bg-emerald-500' : 'bg-indigo-600'
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>

          <p className="text-xs text-slate-600">
            {met
              ? 'Goal reached for this week! Keep up the momentum.'
              : `${remaining} more ${remaining === 1 ? 'application' : 'applications'} needed to reach your weekly goal.`}
          </p>

          {editing && (
            <form
              onSubmit={handleSubmit}
              className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3"
            >
              <label htmlFor="weekly-goal-input" className="text-xs font-medium text-slate-600">
                Target / week:
              </label>
              <input
                id="weekly-goal-input"
                type="number"
                min={1}
                max={100}
                step={1}
                value={draft}
                disabled={saving}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setError('')
                }}
                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
              />
              <button
                type="submit"
                disabled={saving}
                aria-label="Save weekly goal"
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(false)
                  setError('')
                }}
                aria-label="Cancel editing weekly goal"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
              {error && (
                <p className="w-full text-xs text-rose-600" role="alert">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </section>
  )
}
