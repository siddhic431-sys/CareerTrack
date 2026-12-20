import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import {
  AlertCircle,
  Briefcase,
  Calendar,
  Plus,
  RefreshCw,
  Send,
  TrendingUp,
  Trophy,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { ApplicationActivityChart } from '../components/ApplicationActivityChart'
import { DashboardRemindersCard } from '../components/DashboardRemindersCard'
import { DashboardUpcomingInterviews } from '../components/DashboardUpcomingInterviews'
import { EmptyState } from '../components/EmptyState'
import { StatCardSkeleton } from '../components/LoadingSkeleton'
import { QuickActions } from '../components/QuickActions'
import { RecentApplications } from '../components/RecentApplications'
import { StatCard } from '../components/StatCard'
import { StatusDistributionChart } from '../components/StatusDistributionChart'
import { UpcomingFollowUps } from '../components/UpcomingFollowUps'
import { useAuth } from '../hooks/useAuth'
import { applicationsApi } from '../services/applications'
import { interviewsApi } from '../services/interviews'
import { remindersApi } from '../services/reminders'
import { getBrowserTimeZone } from '../utils/timezone'

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const browserTimeZone = useMemo(() => getBrowserTimeZone(), [])
  const {
    refreshTick,
    triggerRefresh,
    interviewRefreshTick = 0,
    triggerInterviewRefresh,
    reminderRefreshTick = 0,
    triggerReminderRefresh,
    openAddModal,
    openEditModal,
    openDetailModal,
    showToast,
  } = useOutletContext()

  const firstName = user?.name?.trim()?.split(/\s+/)[0] || 'there'
  const [todayLabel] = useState(() =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date()),
  )

  const statsKey = String(refreshTick)
  const interviewKey = `${refreshTick}|${interviewRefreshTick}`
  const reminderKey = `${refreshTick}|${interviewRefreshTick}|${reminderRefreshTick}|${browserTimeZone}`
  const [statsState, setStatsState] = useState({ key: null, data: null, error: '' })
  const [recentState, setRecentState] = useState({ key: null, data: [], error: '' })
  const [upcomingState, setUpcomingState] = useState({ key: null, data: [], total: 0, error: '' })
  const [reminderState, setReminderState] = useState({ key: null, data: null, error: '' })
  const [completingReminder, setCompletingReminder] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = statsKey

    applicationsApi
      .getStats({ signal: controller.signal })
      .then((res) => setStatsState({ key: currentKey, data: res.data, error: '' }))
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setStatsState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to load dashboard statistics.',
        })
      })

    return () => controller.abort()
  }, [statsKey])

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = statsKey

    applicationsApi
      .list(
        { sortBy: 'createdAt', order: 'desc', page: 1, limit: 5 },
        { signal: controller.signal },
      )
      .then((res) => setRecentState({ key: currentKey, data: res.data || [], error: '' }))
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setRecentState({
          key: currentKey,
          data: [],
          error: error?.message || 'Unable to load recent applications.',
        })
      })

    return () => controller.abort()
  }, [statsKey])

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = interviewKey

    interviewsApi
      .list({ upcoming: 'true', limit: 5 }, { signal: controller.signal })
      .then((res) =>
        setUpcomingState({
          key: currentKey,
          data: res.data || [],
          total: res.meta?.total ?? (res.data?.length || 0),
          error: '',
        }),
      )
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setUpcomingState({
          key: currentKey,
          data: [],
          total: 0,
          error: error?.message || 'Unable to load upcoming interviews.',
        })
      })

    return () => controller.abort()
  }, [interviewKey])

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = reminderKey

    remindersApi
      .summary({ tz: browserTimeZone }, { signal: controller.signal })
      .then((res) => setReminderState({ key: currentKey, data: res.data, error: '' }))
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setReminderState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to load reminders.',
        })
      })

    return () => controller.abort()
  }, [reminderKey, browserTimeZone])

  const handleQuickCompleteReminder = async (rem) => {
    if (completingReminder) return
    setCompletingReminder(true)
    try {
      await remindersApi.lifecycle(rem._id, {
        action: 'complete',
        expectedVersion: rem.version ?? 0,
      })
      showToast?.('Reminder marked completed.')
      triggerReminderRefresh?.()
    } catch (error) {
      showToast?.(error?.message || 'Unable to complete reminder.', 'error')
      if (error?.status === 409) triggerReminderRefresh?.()
    } finally {
      setCompletingReminder(false)
    }
  }

  const statsLoading = statsState.key !== statsKey
  const stats = statsState.data
  const statsError = statsLoading ? '' : statsState.error

  const recentLoading = recentState.key !== statsKey
  const recentApps = recentState.data
  const recentError = recentLoading ? '' : recentState.error

  const upcomingLoading = upcomingState.key !== interviewKey
  const upcomingInterviews = upcomingState.data
  const upcomingInterviewsTotal = upcomingState.total
  const upcomingInterviewsError = upcomingLoading ? '' : upcomingState.error

  const remindersLoading = reminderState.key !== reminderKey
  const reminderSummary = reminderState.data
  const remindersError = remindersLoading ? '' : reminderState.error

  const goToStatus = (status) => {
    navigate(status ? `/applications?status=${encodeURIComponent(status)}` : '/applications')
  }

  const outcomeRateValue =
    stats?.positiveOutcomeRate !== undefined ? stats.positiveOutcomeRate : stats?.responseRate

  const positiveOutcomeDisplay =
    outcomeRateValue !== null && outcomeRateValue !== undefined ? `${outcomeRateValue}%` : '—'

  const positiveOutcomeHint =
    stats && stats.responseDenominator > 0
      ? `Assessment/Interview/Offer of ${stats.responseDenominator} submitted`
      : 'No submitted applications yet'

  const statCards = [
    {
      label: 'Total Applications',
      value: stats?.total ?? 0,
      hint: 'All tracked roles',
      icon: Briefcase,
      iconBg: 'bg-indigo-50 text-indigo-600',
      valueClass: 'text-slate-900',
      accentClass: 'bg-indigo-500',
      onClick: () => goToStatus(''),
    },
    {
      label: 'Applied',
      value: stats?.byStatus?.Applied ?? 0,
      hint: 'Awaiting response',
      icon: Send,
      iconBg: 'bg-blue-50 text-blue-600',
      valueClass: 'text-blue-700',
      accentClass: 'bg-blue-500',
      onClick: () => goToStatus('Applied'),
    },
    {
      label: 'Interviews',
      value: stats?.byStatus?.Interview ?? 0,
      hint: 'Active interview stage',
      icon: UserCheck,
      iconBg: 'bg-violet-50 text-violet-600',
      valueClass: 'text-violet-700',
      accentClass: 'bg-violet-500',
      onClick: () => goToStatus('Interview'),
    },
    {
      label: 'Offers',
      value: stats?.byStatus?.Offer ?? 0,
      hint: 'Received offers',
      icon: Trophy,
      iconBg: 'bg-emerald-50 text-emerald-600',
      valueClass: 'text-emerald-700',
      accentClass: 'bg-emerald-500',
      onClick: () => goToStatus('Offer'),
    },
    {
      label: 'Rejected',
      value: stats?.byStatus?.Rejected ?? 0,
      hint: 'Closed applications',
      icon: XCircle,
      iconBg: 'bg-rose-50 text-rose-600',
      valueClass: 'text-rose-700',
      accentClass: 'bg-rose-500',
      onClick: () => goToStatus('Rejected'),
    },
    {
      label: 'Positive Outcome Rate',
      value: positiveOutcomeDisplay,
      hint: positiveOutcomeHint,
      icon: TrendingUp,
      iconBg: 'bg-amber-50 text-amber-700',
      valueClass: 'text-slate-900',
      accentClass: 'bg-amber-500',
      onClick: () => navigate('/analytics'),
    },
  ]

  const isEmptyAccount = !statsLoading && !statsError && stats?.total === 0

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section
        aria-label="Welcome overview"
        className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-600">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{todayLabel}</span>
          </div>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Welcome back, {firstName}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {statsLoading
              ? 'Loading your latest job-search summary…'
              : stats?.total > 0
                ? `You are tracking ${stats.total} ${stats.total === 1 ? 'application' : 'applications'}${
                    stats.upcomingFollowUps > 0
                      ? ` with ${stats.upcomingFollowUps} upcoming ${stats.upcomingFollowUps === 1 ? 'follow-up' : 'follow-ups'}.`
                      : '.'
                  }`
                : 'Ready to organize your job search? Add your first application to get started.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Application
        </button>
      </section>

      {/* Statistics Cards */}
      {statsError ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-rose-900">Unable to load statistics</p>
              <p className="text-xs text-rose-700">{statsError}</p>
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
      ) : (
        <section aria-label="Key metrics">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4 xl:grid-cols-6">
            {statsLoading
              ? Array.from({ length: 6 }).map((_, idx) => <StatCardSkeleton key={idx} />)
              : statCards.map((card) => <StatCard key={card.label} {...card} />)}
          </div>
        </section>
      )}

      {/* Helpful Getting-Started Empty State when account has 0 applications */}
      {isEmptyAccount && <EmptyState onAction={openAddModal} />}

      {/* Charts Row */}
      {!isEmptyAccount && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <ApplicationActivityChart activity30d={stats?.activity30d || []} loading={statsLoading} />
          </div>
          <div>
            <StatusDistributionChart
              stats={stats}
              loading={statsLoading}
              onSelectStatus={(status) => goToStatus(status)}
            />
          </div>
        </div>
      )}

      {/* Recent Applications + Right Rail */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RecentApplications
            applications={recentApps}
            loading={recentLoading}
            error={recentError}
            onRetry={triggerRefresh}
            onView={openDetailModal}
            onEdit={openEditModal}
            onAddClick={openAddModal}
          />
        </div>

        <div className="space-y-5">
          <DashboardRemindersCard
            summary={reminderSummary}
            loading={remindersLoading}
            error={remindersError}
            onRetry={triggerReminderRefresh}
            onQuickComplete={handleQuickCompleteReminder}
            completing={completingReminder}
          />
          <DashboardUpcomingInterviews
            interviews={upcomingInterviews}
            total={upcomingInterviewsTotal}
            loading={upcomingLoading}
            error={upcomingInterviewsError}
            onRetry={triggerInterviewRefresh}
          />
          <UpcomingFollowUps
            items={stats?.upcomingFollowUpsList || []}
            loading={statsLoading}
            onSelect={openDetailModal}
          />
          <QuickActions onAddClick={openAddModal} />
        </div>
      </div>
    </div>
  )
}
