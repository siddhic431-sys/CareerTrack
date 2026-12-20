import { AlertCircle, ShieldAlert, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ACCOUNT_DELETE_PHRASE } from '../../constants/settings'
import { formatBytes } from '../../constants/resumes'
import { authApi } from '../../services/auth'
import { formatInterviewDate } from '../../utils/timezone'

export function DataPrivacySection({ user, onAccountDeleted }) {
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [currentPassword, setCurrentPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    authApi
      .getPrivacySummary({ signal: controller.signal })
      .then((res) => setSummary(res.data))
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const handleDelete = async (e) => {
    e.preventDefault()
    if (deleting) return
    setError('')

    if (!currentPassword) {
      setError('Enter your current password to confirm account deletion.')
      return
    }
    if (confirmation.trim() !== ACCOUNT_DELETE_PHRASE) {
      setError(`Type "${ACCOUNT_DELETE_PHRASE}" exactly to confirm.`)
      return
    }

    setDeleting(true)
    try {
      await authApi.deleteAccount({ currentPassword, confirmation: confirmation.trim() })
      onAccountDeleted('Your account and all associated data have been permanently deleted.')
      navigate('/login', { replace: true })
    } catch (err) {
      setError(err?.message || 'Unable to delete account.')
      setDeleting(false)
    }
  }

  const counts = summary?.counts || { applications: 0, interviews: 0, reminders: 0, resumes: 0, resumeStorageBytes: 0 }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Your CareerTrack Data</h2>
        <p className="mt-1 text-xs text-slate-500">
          All records are strictly scoped to your account and never shared with other users.
          Full CSV export will arrive in Step 3.9.
        </p>

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Account Created</p>
              <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                {formatInterviewDate(summary?.createdAt || user?.createdAt, user?.timezone || 'UTC')}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Applications</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{counts.applications}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Interviews</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{counts.interviews}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Reminders</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{counts.reminders}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Resumes &amp; Storage</p>
              <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                {counts.resumes || 0} ({formatBytes(counts.resumeStorageBytes || 0)})
              </p>
            </div>
          </div>
        )}
      </section>

      <form
        onSubmit={handleDelete}
        className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/40 p-6"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-rose-900">Danger Zone — Delete Account</h2>
            <p className="mt-1 text-xs leading-relaxed text-rose-800">
              Permanently deletes your account, applications, status history, interviews, reminders,
              notifications, and active sessions in one atomic transaction. This action cannot be undone.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="del-pw" className="mb-1 block text-xs font-medium text-rose-900">
              Current Password
            </label>
            <input
              id="del-pw"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="del-confirm" className="mb-1 block text-xs font-medium text-rose-900">
              Type <code className="rounded bg-rose-100 px-1 py-0.5 font-mono text-[11px]">{ACCOUNT_DELETE_PHRASE}</code>
            </label>
            <input
              id="del-confirm"
              type="text"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder={ACCOUNT_DELETE_PHRASE}
              className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={deleting || confirmation.trim() !== ACCOUNT_DELETE_PHRASE || !currentPassword}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {deleting ? 'Deleting…' : 'Delete Account Permanently'}
          </button>
        </div>
      </form>
    </div>
  )
}
