import { AlertCircle, CheckCircle2, Eye, EyeOff, Laptop, LogOut, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../../services/auth'
import { formatInterviewDate, formatInterviewTime } from '../../utils/timezone'

export function SecuritySection({ user, onSignedOut }) {
  const navigate = useNavigate()
  const timeZone = user?.timezone || 'UTC'

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [pwStatus, setPwStatus] = useState({ type: '', message: '' })
  const [pwSaving, setPwSaving] = useState(false)

  // Active sessions state
  const [sessions, setSessions] = useState([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsTick, setSessionsTick] = useState(0)
  const [sessStatus, setSessStatus] = useState({ type: '', message: '' })
  const [sessBusy, setSessBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    authApi
      .getSessions({ signal: controller.signal })
      .then((res) => setSessions(res.data?.sessions || []))
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setSessionsLoading(false)
      })
    return () => controller.abort()
  }, [sessionsTick])

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (pwSaving) return

    if (!currentPassword || newPassword.length < 8) {
      setPwStatus({ type: 'error', message: 'Enter your current password and a new password (min 8 chars).' })
      return
    }
    if (newPassword !== confirmPassword) {
      setPwStatus({ type: 'error', message: 'New password and confirmation do not match.' })
      return
    }

    setPwSaving(true)
    setPwStatus({ type: '', message: '' })
    try {
      await authApi.changePassword({ currentPassword, newPassword, confirmPassword })
      onSignedOut('Password changed successfully. Please sign in with your new password.')
      navigate('/login', { replace: true })
    } catch (err) {
      setPwStatus({ type: 'error', message: err?.message || 'Unable to change password.' })
    } finally {
      setPwSaving(false)
    }
  }

  const handleRevokeOne = async (sessionId, isCurrent) => {
    if (sessBusy) return
    setSessBusy(true)
    setSessStatus({ type: '', message: '' })
    try {
      await authApi.revokeSession(sessionId)
      if (isCurrent) {
        onSignedOut('Current session signed out.')
        navigate('/login', { replace: true })
        return
      }
      setSessStatus({ type: 'success', message: 'Session revoked.' })
      setSessionsTick((t) => t + 1)
    } catch (err) {
      setSessStatus({ type: 'error', message: err?.message || 'Unable to revoke session.' })
    } finally {
      setSessBusy(false)
    }
  }

  const handleRevokeOthers = async () => {
    if (sessBusy) return
    setSessBusy(true)
    setSessStatus({ type: '', message: '' })
    try {
      await authApi.revokeOtherSessions()
      setSessStatus({ type: 'success', message: 'Signed out all other sessions.' })
      setSessionsTick((t) => t + 1)
    } catch (err) {
      setSessStatus({ type: 'error', message: err?.message || 'Unable to revoke other sessions.' })
    } finally {
      setSessBusy(false)
    }
  }

  const handleRevokeAll = async () => {
    if (sessBusy) return
    setSessBusy(true)
    try {
      await authApi.revokeAllSessions()
      onSignedOut('Signed out of all sessions. Please sign in again.')
      navigate('/login', { replace: true })
    } catch (err) {
      setSessStatus({ type: 'error', message: err?.message || 'Unable to sign out all sessions.' })
      setSessBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Change Password</h2>
            <p className="text-xs text-slate-500">
              Changing your password immediately signs out all active sessions and invalidates existing access tokens.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            {showPw ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            {showPw ? 'Hide' : 'Show'}
          </button>
        </div>

        {pwStatus.message && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {pwStatus.message}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="sec-cur-pw" className="mb-1 block text-xs font-medium text-slate-700">
              Current Password
            </label>
            <input
              id="sec-cur-pw"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sec-new-pw" className="mb-1 block text-xs font-medium text-slate-700">
              New Password
            </label>
            <input
              id="sec-new-pw"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sec-cfm-pw" className="mb-1 block text-xs font-medium text-slate-700">
              Confirm New Password
            </label>
            <input
              id="sec-cfm-pw"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={pwSaving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
          >
            {pwSaving ? 'Updating…' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Active Sessions */}
      <section aria-label="Active sessions" className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Active Sessions</h2>
              <p className="text-xs text-slate-500">
                Grouped by session family. Only non-sensitive browser metadata is shown.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {sessions.length > 1 && (
              <button
                type="button"
                disabled={sessBusy}
                onClick={handleRevokeOthers}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Sign out others
              </button>
            )}
            <button
              type="button"
              disabled={sessBusy}
              onClick={handleRevokeAll}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              Sign out all
            </button>
          </div>
        </div>

        {sessStatus.message && (
          <div
            role={sessStatus.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              sessStatus.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {sessStatus.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {sessStatus.message}
          </div>
        )}

        {sessionsLoading ? (
          <div className="space-y-2">
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-900">{s.browserLabel}</p>
                      {s.isCurrent && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                          Current session
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      Created {formatInterviewDate(s.createdAt, timeZone)} · Last active{' '}
                      {formatInterviewTime(s.lastActiveAt, timeZone)} · Expires{' '}
                      {formatInterviewDate(s.expiresAt, timeZone)}
                    </p>
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    disabled={sessBusy}
                    onClick={() => handleRevokeOne(s.id, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
