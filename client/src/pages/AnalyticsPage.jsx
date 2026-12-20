import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FlaskConical,
  Layers,
  Percent,
  RefreshCw,
  Send,
  Trophy,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { EmptyState } from '../components/EmptyState'
import { ExportModal } from '../components/exports/ExportModal'
import { StatCardSkeleton } from '../components/LoadingSkeleton'
import { StatCard } from '../components/StatCard'
import { StatusBadge } from '../components/StatusBadge'
import { StatusDistributionChart } from '../components/StatusDistributionChart'
import { AnalyticsActivityChart } from '../components/analytics/AnalyticsActivityChart'
import { DateRangeFilter } from '../components/analytics/DateRangeFilter'
import { FollowUpOverviewCard } from '../components/analytics/FollowUpOverviewCard'
import { SmartInsightsCard } from '../components/analytics/SmartInsightsCard'
import { TopCompaniesCard } from '../components/analytics/TopCompaniesCard'
import { WeeklyGoalCard } from '../components/analytics/WeeklyGoalCard'
import { WeeklyTrendsChart } from '../components/analytics/WeeklyTrendsChart'
import { WorkModeChart } from '../components/analytics/WorkModeChart'
import { useAuth } from '../hooks/useAuth'
import { applicationsApi } from '../services/applications'

const formatRate = (value) => (value !== null && value !== undefined ? `${value}%` : '—')

export function AnalyticsPage() {
  const { updateWeeklyGoal } = useAuth()
  const navigate = useNavigate()
  const { refreshTick, triggerRefresh, openAddModal, openDetailModal, showToast } =
    useOutletContext()

  const [range, setRange] = useState('30d')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [exportOpen, setExportOpen] = useState(false)

  const queryKey = `${refreshTick}|${range}|${customStart}|${customEnd}`
  const [analyticsState, setAnalyticsState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (range === 'custom' && (!customStart || !customEnd)) return undefined
    const controller = new AbortController()
    const currentKey = queryKey

    const params = { range }
    if (range === 'custom') {
      params.startDate = customStart
      params.endDate = customEnd
    }

    applicationsApi
      .getAnalytics(params, { signal: controller.signal })
      .then((res) => setAnalyticsState({ key: currentKey, data: res.data, error: '' }))
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setAnalyticsState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to load analytics data.',
        })
      })

    return () => controller.abort()
  }, [range, customStart, customEnd, queryKey])

  const awaitingCustom = range === 'custom' && (!customStart || !customEnd)
  const loading = !awaitingCustom && analyticsState.key !== queryKey
  const data = analyticsState.data
  const error = loading ? '' : analyticsState.error

  const handleSaveGoal = useCallback(
    async (goal) => {
      await updateWeeklyGoal(goal)
      showToast(`Weekly goal updated to ${goal} applications.`)
      triggerRefresh()
    },
    [updateWeeklyGoal, showToast, triggerRefresh],
  )

  const summary = data?.summary
  const outcomeDenom = summary?.outcomeDenominator ?? 0

  const primaryCards = [
    {
      label: 'Total Submitted',
      value: summary?.submitted ?? 0,
      hint: 'Excludes Saved',
      icon: Send,
      iconBg: 'bg-indigo-50 text-indigo-600',
      accentClass: 'bg-indigo-500',
    },
    {
      label: 'Current Active',
      value: summary?.active ?? 0,
      hint: 'Applied + Assessment + Interview',
      icon: Layers,
      iconBg: 'bg-blue-50 text-blue-600',
      accentClass: 'bg-blue-500',
    },
    {
      label: 'Assessments',
      value: summary?.assessments ?? 0,
      hint: 'Current stage count',
      icon: FlaskConical,
      iconBg: 'bg-amber-50 text-amber-700',
      accentClass: 'bg-amber-500',
    },
    {
      label: 'Interviews',
      value: summary?.interviews ?? 0,
      hint: 'Current stage count',
      icon: UserCheck,
      iconBg: 'bg-violet-50 text-violet-600',
      valueClass: 'text-violet-700',
      accentClass: 'bg-violet-500',
    },
    {
      label: 'Offers',
      value: summary?.offers ?? 0,
      hint: 'Current stage count',
      icon: Trophy,
      iconBg: 'bg-emerald-50 text-emerald-600',
      valueClass: 'text-emerald-700',
      accentClass: 'bg-emerald-500',
    },
    {
      label: 'Rejections',
      value: summary?.rejections ?? 0,
      hint: 'Current stage count',
      icon: XCircle,
      iconBg: 'bg-rose-50 text-rose-600',
      valueClass: 'text-rose-700',
      accentClass: 'bg-rose-500',
    },
  ]

  const rateCards = [
    {
      label: 'Interview-Stage Rate',
      value: formatRate(summary?.interviewStageRate),
      hint: outcomeDenom > 0 ? `Interview / ${outcomeDenom} submitted` : 'No submitted denominator',
      icon: UserCheck,
      iconBg: 'bg-violet-50 text-violet-600',
      accentClass: 'bg-violet-500',
    },
    {
      label: 'Offer-Stage Rate',
      value: formatRate(summary?.offerStageRate),
      hint: outcomeDenom > 0 ? `Offer / ${outcomeDenom} submitted` : 'No submitted denominator',
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-600',
      accentClass: 'bg-emerald-500',
    },
    {
      label: 'Positive Outcome Rate',
      value: formatRate(summary?.positiveOutcomeRate),
      hint:
        outcomeDenom > 0
          ? `(Assessment+Interview+Offer) / ${outcomeDenom}`
          : 'Excludes Saved & Withdrawn',
      icon: Percent,
      iconBg: 'bg-indigo-50 text-indigo-600',
      accentClass: 'bg-indigo-500',
    },
  ]

  const noApplicationsAtAll = !loading && !error && data?.totalAllTime === 0

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Real-time snapshots of your job search pipeline, weekly targets, and follow-ups. Current
          statuses are shown — historical stage conversion funnels are not fabricated.
        </p>
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export Report CSV
        </button>
      </div>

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

      {error && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-rose-900">Unable to load analytics</p>
              <p className="text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={triggerRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Performance KPI Grid */}
      <section aria-label="Performance metrics" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4 xl:grid-cols-6">
          {loading
            ? Array.from({ length: 6 }).map((_, i) => <StatCardSkeleton key={i} />)
            : primaryCards.map((card) => <StatCard key={card.label} {...card} />)}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
          {loading
            ? Array.from({ length: 3 }).map((_, i) => <StatCardSkeleton key={i} />)
            : rateCards.map((card) => <StatCard key={card.label} {...card} />)}
        </div>
      </section>

      {noApplicationsAtAll && <EmptyState onAction={openAddModal} />}

      {/* Weekly Goal + Rule-Based Insights */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <WeeklyGoalCard
          weeklyGoal={data?.weeklyGoal}
          loading={loading}
          onSaveGoal={handleSaveGoal}
        />
        <div className="xl:col-span-2">
          <SmartInsightsCard insights={data?.insights || []} loading={loading} />
        </div>
      </div>

      {/* Activity & Outcomes Row */}
      {!noApplicationsAtAll && (
        <>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <AnalyticsActivityChart
                series={data?.activitySeries || []}
                granularity={data?.range?.granularity || 'day'}
                loading={loading}
              />
            </div>
            <div>
              <StatusDistributionChart
                stats={summary}
                loading={loading}
                onSelectStatus={(status) => navigate(`/applications?status=${encodeURIComponent(status)}`)}
              />
            </div>
          </div>

          {/* Weekly Trends + Work Mode + Top Companies */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <WeeklyTrendsChart
                trends={data?.weeklyTrends || []}
                goal={data?.weeklyGoal?.goal ?? 10}
                loading={loading}
              />
            </div>
            <WorkModeChart data={data?.workModeDistribution || []} loading={loading} />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <TopCompaniesCard companies={data?.topCompanies || []} loading={loading} />

            <section
              aria-label="Application status breakdown table"
              className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs xl:col-span-2"
            >
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Status Breakdown</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Current status counts and share of total tracked applications in the selected range
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[360px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      <th className="px-5 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Count</th>
                      <th className="px-5 py-2.5 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.statusBreakdown || []).map((row) => (
                      <tr key={row.status} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums">
                          {row.count}
                        </td>
                        <td className="px-5 py-2.5 text-right text-xs text-slate-500 tabular-nums">
                          {row.percent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <FollowUpOverviewCard
            followUps={data?.followUps}
            loading={loading}
            onSelectApplication={openDetailModal}
          />
        </>
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="analytics"
        initialRange={range}
        initialStartDate={customStart}
        initialEndDate={customEnd}
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
