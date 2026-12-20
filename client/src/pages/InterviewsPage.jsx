import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { ExportModal } from '../components/exports/ExportModal'
import { CalendarAgendaView } from '../components/interviews/CalendarAgendaView'
import { CalendarMonthView } from '../components/interviews/CalendarMonthView'
import { CalendarWeekView } from '../components/interviews/CalendarWeekView'
import { InterviewDetailModal } from '../components/interviews/InterviewDetailModal'
import { InterviewFormModal } from '../components/interviews/InterviewFormModal'
import { INTERVIEW_STATUSES } from '../constants/interviews'
import { interviewsApi } from '../services/interviews'
import {
  addDaysToDateKey,
  formatCountdown,
  formatInterviewDate,
  formatInterviewTime,
  getAvailableTimeZones,
  getBrowserTimeZone,
  getDateKeyInTimeZone,
  getStartOfCalendarWeek,
} from '../utils/timezone'

export function InterviewsPage() {
  const {
    openDetailModal,
    openAddReminderModal,
    showToast,
    interviewRefreshTick = 0,
    reminderRefreshTick = 0,
    triggerReminderRefresh,
  } = useOutletContext()

  const [displayTimeZone, setDisplayTimeZone] = useState(() => getBrowserTimeZone())
  const [view, setView] = useState('month')
  const [statusFilter, setStatusFilter] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Anchor month & week
  const todayKey = useMemo(() => getDateKeyInTimeZone(nowMs, displayTimeZone), [nowMs, displayTimeZone])
  const [anchorDateKey, setAnchorDateKey] = useState(() => todayKey)

  const [anchorY, anchorM] = anchorDateKey.split('-').map(Number)
  const monthYear = anchorY
  const monthIndex = anchorM - 1
  const weekStartKey = getStartOfCalendarWeek(anchorDateKey)

  const timeZones = getAvailableTimeZones(displayTimeZone)

  const queryKey = `${refreshTick}|${interviewRefreshTick}|${statusFilter}`
  const [state, setState] = useState({ key: null, items: [], error: '' })

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editingInterview, setEditingInterview] = useState(null)
  const [defaultDate, setDefaultDate] = useState('')
  const [selectedInterview, setSelectedInterview] = useState(null)
  const [detailBusy, setDetailBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = queryKey

    interviewsApi
      .list({ status: statusFilter, limit: 200 }, { signal: controller.signal })
      .then((res) => setState({ key: currentKey, items: res.data || [], error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setState({
          key: currentKey,
          items: [],
          error: err?.message || 'Unable to load interviews.',
        })
      })

    return () => controller.abort()
  }, [queryKey, statusFilter])

  const loading = state.key !== queryKey
  const interviews = state.items
  const error = loading ? '' : state.error

  const upcomingInterviews = useMemo(
    () =>
      interviews
        .filter((item) => item.status === 'Scheduled' && new Date(item.startAt).getTime() >= nowMs - 60000)
        .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
        .slice(0, 6),
    [interviews, nowMs],
  )

  const handleNavigatePeriod = (dir) => {
    if (view === 'month') {
      const dt = new Date(Date.UTC(monthYear, monthIndex + dir, 1))
      setAnchorDateKey(dt.toISOString().slice(0, 10))
    } else if (view === 'week') {
      setAnchorDateKey(addDaysToDateKey(anchorDateKey, dir * 7))
    }
  }

  const periodLabel =
    view === 'month'
      ? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
          new Date(Date.UTC(monthYear, monthIndex, 1)),
        )
      : view === 'week'
        ? `${weekStartKey} → ${addDaysToDateKey(weekStartKey, 6)}`
        : 'All Scheduled & Past'

  const triggerReload = useCallback(() => {
    setRefreshTick((t) => t + 1)
    triggerReminderRefresh?.()
  }, [triggerReminderRefresh])

  const openScheduleModal = (dateKey = '') => {
    setEditingInterview(null)
    setDefaultDate(dateKey || todayKey)
    setFormOpen(true)
  }

  const handleFormSubmit = async (payload) => {
    if (editingInterview?._id) {
      const res = await interviewsApi.update(editingInterview._id, payload)
      if (res.warnings?.length > 0) {
        showToast(`Interview updated (${res.warnings[0].message})`)
      } else {
        showToast('Interview updated successfully.')
      }
    } else {
      const res = await interviewsApi.create(payload)
      if (res.warnings?.length > 0) {
        showToast(`Interview scheduled (${res.warnings[0].message})`)
      } else {
        showToast('Interview scheduled successfully.')
      }
    }
    setFormOpen(false)
    setEditingInterview(null)
    setSelectedInterview(null)
    triggerReload()
  }

  const handleQuickUpdate = async (interview, patch) => {
    if (detailBusy) return
    setDetailBusy(true)
    try {
      const res = await interviewsApi.update(interview._id, {
        ...patch,
        expectedVersion: interview.version ?? 0,
      })
      setSelectedInterview(res.data)
      showToast('Interview updated.')
      triggerReload()
    } catch (err) {
      showToast(err?.message || 'Unable to update interview.', 'error')
      if (err?.status === 409) triggerReload()
    } finally {
      setDetailBusy(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await interviewsApi.remove(deleteTarget._id)
      setDeleteTarget(null)
      setSelectedInterview(null)
      showToast('Interview deleted (application preserved).')
      triggerReload()
    } catch (err) {
      showToast(err?.message || 'Unable to delete interview.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="group" aria-label="Calendar view">
            {[
              { id: 'month', label: 'Month' },
              { id: 'week', label: 'Week' },
              { id: 'agenda', label: 'Agenda' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={view === opt.id}
                onClick={() => setView(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  view === opt.id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {view !== 'agenda' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNavigatePeriod(-1)}
                aria-label="Previous period"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDateKey(todayKey)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleNavigatePeriod(1)}
                aria-label="Next period"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="ml-2 text-sm font-semibold text-slate-900 tabular-nums">{periodLabel}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by interview status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All statuses</option>
            {INTERVIEW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Display timezone"
            value={displayTimeZone}
            onChange={(e) => setDisplayTimeZone(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            {timeZones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export
          </button>

          <button
            type="button"
            onClick={() => openScheduleModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Schedule Interview
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-7 w-7 text-rose-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-rose-900">Unable to load interviews</p>
          <p className="mt-1 text-xs text-rose-700">{error}</p>
          <button
            type="button"
            onClick={triggerReload}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-4">
          <div className="xl:col-span-3">
            {loading ? (
              <div className="h-[460px] animate-pulse rounded-xl border border-slate-200 bg-slate-100/80" />
            ) : view === 'month' ? (
              <CalendarMonthView
                monthYear={monthYear}
                monthIndex={monthIndex}
                interviews={interviews}
                displayTimeZone={displayTimeZone}
                onSelectDate={(key) => openScheduleModal(key)}
                onSelectInterview={setSelectedInterview}
                onJumpToAgenda={() => setView('agenda')}
              />
            ) : view === 'week' ? (
              <CalendarWeekView
                weekStartKey={weekStartKey}
                interviews={interviews}
                displayTimeZone={displayTimeZone}
                onSelectDate={(key) => openScheduleModal(key)}
                onSelectInterview={setSelectedInterview}
              />
            ) : (
              <CalendarAgendaView
                interviews={interviews}
                displayTimeZone={displayTimeZone}
                onSelectInterview={setSelectedInterview}
              />
            )}
          </div>

          {/* Upcoming Interviews Panel */}
          <aside className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Upcoming Interviews</h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">Shown in {displayTimeZone}</p>

            {loading ? (
              <div className="mt-4 space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : upcomingInterviews.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                No upcoming scheduled interviews.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {upcomingInterviews.map((item) => (
                  <li key={item._id}>
                    <button
                      type="button"
                      onClick={() => setSelectedInterview(item)}
                      className="block w-full rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.application?.company}
                        </p>
                        <span className="shrink-0 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 tabular-nums">
                          {formatCountdown(item.startAt, nowMs)}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {item.application?.role} · {item.interviewType}
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-600 tabular-nums">
                        <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        {formatInterviewDate(item.startAt, displayTimeZone)},{' '}
                        {formatInterviewTime(item.startAt, displayTimeZone)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {formOpen && (
        <InterviewFormModal
          key={editingInterview?._id || `new-${defaultDate}`}
          interview={editingInterview}
          defaultDate={defaultDate}
          defaultTimeZone={displayTimeZone}
          onClose={() => {
            setFormOpen(false)
            setEditingInterview(null)
          }}
          onSubmit={handleFormSubmit}
        />
      )}

      {selectedInterview && (
        <InterviewDetailModal
          interview={selectedInterview}
          displayTimeZone={displayTimeZone}
          busy={detailBusy}
          reminderRefreshTick={reminderRefreshTick}
          onAddReminder={(item) =>
            openAddReminderModal?.({
              applicationId: item.application?._id || item.application || '',
              interviewId: item._id,
            })
          }
          onClose={() => setSelectedInterview(null)}
          onEdit={(item) => {
            setSelectedInterview(null)
            setEditingInterview(item)
            setFormOpen(true)
          }}
          onQuickUpdate={handleQuickUpdate}
          onDelete={async (item) => {
            setDeleteTarget(item)
          }}
          onViewApplication={(app) => {
            setSelectedInterview(null)
            openDetailModal(app)
          }}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <button
            type="button"
            aria-label="Cancel deletion backdrop"
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Delete interview?</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Delete <strong className="font-semibold text-slate-900">{deleteTarget.title}</strong>?
              Its associated job application will not be deleted.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete Interview'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="interviews"
        initialFilters={statusFilter ? { status: statusFilter } : null}
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
