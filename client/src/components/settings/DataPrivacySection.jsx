import { AlertCircle, CheckCircle2, Download, Loader2, ShieldAlert, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCOUNT_DELETE_PHRASE } from '../../constants/settings'
import { formatBytes } from '../../constants/resumes'
import { authApi } from '../../services/auth'
import { reportsApi } from '../../services/reports'
import { formatInterviewDate } from '../../utils/timezone'

export function DataPrivacySection({ user, onAccountDeleted }) {
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)

  // Personal Data Export (password-confirmed JSON)
  const [exportPassword, setExportPassword] = useState('')
  const [includeJobDescriptions, setIncludeJobDescriptions] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exportSuccess, setExportSuccess] = useState('')

  // Account Deletion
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

  const handlePersonalExport = async (e) => {
    e.preventDefault()
    if (exporting) return
    setExportError('')
    setExportSuccess('')

    if (!exportPassword) {
      setExportError('Enter your current password to download your personal data.')
      return
    }

    setExporting(true)
    try {
      const result = await reportsApi.exportPersonalData({
        currentPassword: exportPassword,
        includeJobDescriptions,
      })
      setExportPassword('')
      setExportSuccess(`Downloaded ${result.filename} (${formatBytes(result.sizeBytes)}).`)
    } catch (err) {
      setExportError(err?.message || 'Unable to export personal data.')
    } finally {
      setExporting(false)
    }
  }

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Your CareerTrack Data</h2>
            <p className="mt-1 text-xs text-slate-500">
              All records are strictly scoped to your account and never shared with other users.
            </p>
          </div>
          <Link
            to="/reports"
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
          >
            Open Reports &amp; CSV Exports →
          </Link>
        </div>

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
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

      {/* Download My Data (Versioned JSON Export) */}
      <form
        onSubmit={handlePersonalExport}
        className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">Download My Data (JSON)</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Re-enter your current password to download a versioned JSON archive of your CareerTrack records.
            Rate limited to 3 requests per 15 minutes.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-800">Included</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
              <li>Non-sensitive profile &amp; preferences</li>
              <li>Applications, status history &amp; interviews</li>
              <li>Reminders &amp; notifications</li>
              <li>Resume metadata &amp; saved match analyses</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-800">Excluded</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
              <li>Password hashes &amp; refresh-token hashes</li>
              <li>JWT secrets &amp; auth/session internals</li>
              <li>Binary resume files (download on Resumes page)</li>
              <li>Full extracted resume plain text</li>
            </ul>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Note: This convenience export is not a complete database backup and does not include binary attachments.
        </p>

        {exportError && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            {exportError}
          </div>
        )}

        {exportSuccess && (
          <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            {exportSuccess}
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={includeJobDescriptions}
            onChange={(e) => setIncludeJobDescriptions(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Include full saved job description texts (excluded by default)</span>
        </label>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="export-pw" className="mb-1 block text-xs font-medium text-slate-700">
              Confirm Current Password
            </label>
            <input
              id="export-pw"
              type="password"
              autoComplete="current-password"
              value={exportPassword}
              onChange={(e) => setExportPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={exporting || !exportPassword}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Exporting…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" aria-hidden="true" />
                Download My Data
              </>
            )}
          </button>
        </div>
      </form>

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
              notifications, resumes, analyses, and active sessions in one atomic transaction. This action cannot be undone.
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
