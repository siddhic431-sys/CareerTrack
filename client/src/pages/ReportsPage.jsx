import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  AlertCircle,
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { DateRangeFilter } from '../components/analytics/DateRangeFilter'
import { ExportModal } from '../components/exports/ExportModal'
import { useAuth } from '../hooks/useAuth'
import { useChartTheme } from '../hooks/useTheme'
import { reportsApi } from '../services/reports'
import { formatDate } from '../utils/format'

const DATASET_CARDS = [
  { key: 'applications', label: 'Job Applications', icon: Briefcase, desc: 'All matching roles, statuses, links, and resume versions.' },
  { key: 'interviews', label: 'Interviews', icon: CalendarDays, desc: 'Schedule, rounds, meeting modes, statuses, and outcomes.' },
  { key: 'reminders', label: 'Reminders & Follow-ups', icon: Bell, desc: 'Read-only export of lifecycle and snooze-adjusted due dates.' },
  { key: 'resumes', label: 'Resume Metadata', icon: FileText, desc: 'Versions, file types, extraction status, and linked outcomes.' },
  { key: 'analyses', label: 'Match Analyses', icon: Sparkles, desc: 'Rule-based estimated alignment scores and skill gaps.' },
  { key: 'analytics', label: 'Analytics Summary', icon: BarChart3, desc: 'Structured summary, activity series, and weekly goal metrics.' },
]

const formatBytes = (bytes = 0) => {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function ReportsPage() {
  const { user } = useAuth()
  const chartTheme = useChartTheme()
  const { showToast, refreshTick } = useOutletContext() || {}

  const [range, setRange] = useState('30d')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [exportModal, setExportModal] = useState({ open: false, dataset: 'applications' })
  const [localTick, setLocalTick] = useState(0)

  const awaitingCustom = range === 'custom' && (!customStart || !customEnd)
  const queryKey = `${refreshTick}|${localTick}|${range}|${customStart}|${customEnd}`
  const [state, setState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (awaitingCustom) return undefined
    const controller = new AbortController()
    const currentKey = queryKey
    const params = { range }
    if (range === 'custom') {
      params.startDate = customStart
      params.endDate = customEnd
    }
    reportsApi
      .getSummary(params, { signal: controller.signal })
      .then((res) => {
        setState({ key: currentKey, data: res.data, error: '' })
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setState({ key: currentKey, data: null, error: err?.message || 'Unable to load reports.' })
      })
    return () => controller.abort()
  }, [awaitingCustom, queryKey, range, customStart, customEnd])

  const loading = !awaitingCustom && state.key !== queryKey
  const data = state.data
  const error = loading ? '' : state.error
  const analytics = data?.analytics
  const summary = analytics?.summary

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      {/* Branded Print-only Header */}
      <div className="print-only hidden border-b border-slate-300 pb-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">CareerTrack</p>
            <h1 className="text-2xl font-bold text-slate-900">Job Search Progress Report</h1>
            <p className="mt-1 text-sm text-slate-600">
              Prepared for {user?.name || 'User'} · Period:{' '}
              {analytics?.range?.startDate || 'All time'} to {analytics?.range?.endDate || '—'} (UTC)
            </p>
          </div>
          <p className="text-xs text-slate-500">
            Generated {data?.generatedAt ? formatDate(data.generatedAt, user?.dateFormat, user?.timezone) : ''}
          </p>
        </div>
      </div>

      {/* Screen Header */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Reports &amp; Exports</h2>
          <p className="mt-1 text-sm text-slate-500">
            Export formula-safe CSV datasets or print a clean progress report using your browser&apos;s print / Save as PDF dialog.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLocalTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={() => setExportModal({ open: true, dataset: 'applications' })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Date Range Filter */}
      <div className="no-print">
        <DateRangeFilter
          range={range}
          customStart={customStart}
          customEnd={customEnd}
          onSelectRange={(nextRange) => setRange(nextRange)}
          onApplyCustom={(start, end) => {
            setCustomStart(start)
            setCustomEnd(end)
          }}
        />
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load report summary</p>
            <p className="mt-0.5">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setLocalTick((t) => t + 1)}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      )}

      {/* Loaded Report Content */}
      {!loading && data && (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Submitted Applications', value: summary.submitted, badge: 'Selected range' },
              { label: 'Active Pipeline', value: summary.active, badge: 'Selected range' },
              {
                label: 'Interview-Status Rate',
                value: summary.interviewStageRate !== null ? `${summary.interviewStageRate}%` : '—',
                badge: 'Selected range',
              },
              {
                label: 'Offer-Status Rate',
                value: summary.offerStageRate !== null ? `${summary.offerStageRate}%` : '—',
                badge: 'Selected range',
              },
              {
                label: 'Positive Outcome Rate',
                value: summary.positiveOutcomeRate !== null ? `${summary.positiveOutcomeRate}%` : '—',
                badge: 'Selected range',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="print-card rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                    {kpi.badge}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900">{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Activity Chart + Status Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Application Activity</h3>
                  <p className="text-xs text-slate-500">
                    {analytics.range.startDate || 'All time'} to {analytics.range.endDate} (UTC ·{' '}
                    {analytics.range.granularity})
                  </p>
                </div>
              </div>
              {analytics.activitySeries.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  No applications recorded in this period.
                </p>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.activitySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: chartTheme.axis }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: chartTheme.axis }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chartTheme.tooltipBg,
                          borderColor: chartTheme.tooltipBorder,
                          color: chartTheme.tooltipText,
                          borderRadius: '0.75rem',
                        }}
                      />
                      <Bar dataKey="count" name="Applications" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-base font-semibold text-slate-900">Status Distribution</h3>
              <p className="mb-4 text-xs text-slate-500">
                Current status shares across {summary.total} applications in selected range
              </p>
              <div className="space-y-3">
                {analytics.statusBreakdown.map((item) => (
                  <div key={item.status}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.status}</span>
                      <span className="text-slate-500">
                        {item.count} ({item.percent}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600"
                        style={{ width: `${Math.min(100, item.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Interviews, Follow-ups & Analysis Summaries */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Interview Summary</h3>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                  Selected range
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{data.interviews.total}</p>
              <p className="text-xs text-slate-500">Total interview rounds</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                {Object.entries(data.interviews.byOutcome).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-600">{k}</dt>
                    <dd className="font-semibold text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Follow-ups &amp; Reminders</h3>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  Live
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{data.reminders.total}</p>
              <p className="text-xs text-slate-500">Total reminders ({data.reminders.timezone})</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                {Object.entries(data.reminders.counts).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-600">{k}</dt>
                    <dd className="font-semibold text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Match Analyzer</h3>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  Live
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{data.analyses.total}</p>
              <p className="text-xs text-slate-500">Saved analyses</p>
              <div className="mt-4 space-y-2 text-xs text-slate-600">
                <div className="flex justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <span>Avg estimated alignment</span>
                  <span className="font-semibold text-slate-900">
                    {data.analyses.averageEstimatedScore !== null ? `${data.analyses.averageEstimatedScore}/100` : '—'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Scores are deterministic rule-based alignment estimates, not official ATS scores or hiring probabilities.
                </p>
              </div>
            </section>
          </div>

          {/* Resume Usage Summary */}
          <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Resume Usage Summary</h3>
                <p className="text-xs text-slate-500">Metadata only — binary files and extracted text are never exported to CSV.</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                Live
              </span>
            </div>
            {data.resumes.items.length === 0 ? (
              <p className="py-4 text-sm text-slate-400">No resumes uploaded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Version</th>
                      <th className="py-2 pr-3">Type / Size</th>
                      <th className="py-2 pr-3">Extraction</th>
                      <th className="py-2 text-right">Linked Apps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.resumes.items.map((r) => (
                      <tr key={r._id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {r.title}{' '}
                          {r.isDefault && (
                            <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                              Default
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">{r.versionLabel}</td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {(r.fileType || '').toUpperCase()} · {formatBytes(r.fileSize)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">{r.extractionStatus}</td>
                        <td className="py-2.5 text-right font-semibold text-slate-900">{r.linkedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Export Datasets Grid (Screen Only) */}
          <section className="no-print">
            <h3 className="mb-3 text-base font-semibold text-slate-900">Download CSV Exports</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DATASET_CARDS.map((card) => {
                const Icon = card.icon
                return (
                  <div
                    key={card.key}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">{card.label}</h4>
                        <p className="mt-0.5 text-xs text-slate-500">{card.desc}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExportModal({ open: true, dataset: card.key })}
                      className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Configure &amp; Export CSV
                    </button>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Definitions & Limitations */}
          <section className="print-card rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            <h4 className="font-semibold text-slate-800">Metric Definitions &amp; Export Notes</h4>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>
                Analytics date ranges use <strong>effectiveDate = appliedDate || createdAt</strong> in UTC. Live widgets (Follow-ups, Weekly Goal, Reminders, Resumes, Match Analyzer) always show current state.
              </li>
              <li>
                Interview-Status Rate, Offer-Status Rate, and Positive Outcome Rate reflect <strong>current status shares</strong> across submitted applications (excluding Saved &amp; Withdrawn) — not historical stage conversion funnels.
              </li>
              <li>
                CSV exports enforce formula-injection protection by prefixing cells beginning with <code className="font-mono">= + - @ | %</code> or control characters with a single quote (<code className="font-mono">&apos;</code>). Limits: max 5,000 rows, 10 MB per file, 10 export requests / 15 min per user.
              </li>
              <li>
                Private notes, meeting URLs, and full job descriptions are excluded from printable reports and default CSV exports.
              </li>
            </ul>
          </section>
        </>
      )}

      <ExportModal
        isOpen={exportModal.open}
        initialDataset={exportModal.dataset}
        initialRange={range}
        initialStartDate={customStart}
        initialEndDate={customEnd}
        onClose={() => setExportModal((m) => ({ ...m, open: false }))}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
