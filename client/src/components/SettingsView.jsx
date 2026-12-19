import { useEffect, useState } from 'react'
import { API_BASE_URL, checkHealth } from '../services/api'
import { RefreshIcon } from './Icons'

export function SettingsView() {
  const [refreshTick, setRefreshTick] = useState(0)
  const [healthState, setHealthState] = useState({ key: -1, data: null, error: null })

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = refreshTick

    checkHealth({ signal: controller.signal })
      .then((data) => setHealthState({ key: currentKey, data, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setHealthState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to reach backend API.',
        })
      })

    return () => controller.abort()
  }, [refreshTick])

  const health =
    healthState.key !== refreshTick
      ? { state: 'loading', data: null, error: null }
      : healthState.error
        ? { state: 'error', data: null, error: healthState.error }
        : { state: 'connected', data: healthState.data, error: null }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Backend Connection</h2>
            <p className="mt-1 text-sm text-slate-500">
              Live health status reported by your Express API and MongoDB Atlas cluster.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={health.state === 'loading'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <dl className="mt-5 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/70">
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <dt className="text-slate-500">API Base URL</dt>
            <dd className="font-mono text-xs text-slate-800">{API_BASE_URL}</dd>
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <dt className="text-slate-500">API Status</dt>
            <dd>
              {health.state === 'loading' && (
                <span className="text-xs font-medium text-slate-500">Checking…</span>
              )}
              {health.state === 'connected' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Connected
                </span>
              )}
              {health.state === 'error' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                  Unreachable
                </span>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <dt className="text-slate-500">Database</dt>
            <dd className="font-medium text-slate-800">
              {health.state === 'connected' ? health.data?.database?.name || 'connected' : '—'}
            </dd>
          </div>
        </dl>

        {health.state === 'error' && (
          <p className="mt-3 text-xs text-rose-600">{health.error}</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Workspace &amp; Authentication</h2>
        <p className="mt-1 text-sm text-slate-500">
          CareerTrack is currently running as a single-user MVP without user accounts. JWT
          authentication and personal preferences are reserved for a future milestone.
        </p>
      </section>
    </div>
  )
}
