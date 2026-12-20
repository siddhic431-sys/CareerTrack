import {
  AlertCircle,
  Bell,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { ExportModal } from '../components/exports/ExportModal'
import { ReminderFormModal } from '../components/reminders/ReminderFormModal'
import { SnoozeModal } from '../components/reminders/SnoozeMenuModal'
import {
  REMINDER_DISPLAY_STATES,
  REMINDER_PRIORITIES,
  REMINDER_TYPES,
  getPriorityStyle,
  getReminderStateBadgeClass,
} from '../constants/reminders'
import { remindersApi } from '../services/reminders'
import {
  formatInterviewDate,
  formatInterviewTime,
  getAvailableTimeZones,
  getBrowserTimeZone,
} from '../utils/timezone'

const GROUP_ORDER = ['Overdue', 'Due Today', 'Upcoming', 'Snoozed', 'Completed', 'Dismissed']

export function RemindersPage() {
  const {
    openDetailModal,
    showToast,
    reminderRefreshTick = 0,
    triggerReminderRefresh,
  } = useOutletContext()

  const [displayTimeZone, setDisplayTimeZone] = useState(() => getBrowserTimeZone())
  const timeZones = getAvailableTimeZones(displayTimeZone)

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortBy, setSortBy] = useState('effectiveDueAt')
  const [order, setOrder] = useState('asc')
  const [page, setPage] = useState(1)
  const [localTick, setLocalTick] = useState(0)

  const [reconciledOnce, setReconciledOnce] = useState(false)
  const [busyId, setBusyId] = useState(null)

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editingReminder, setEditingReminder] = useState(null)
  const [prefill, setPrefill] = useState(null)
  const [snoozeTarget, setSnoozeTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [searchInput])

  // One-time idempotent backfill reconciliation for legacy apps/interviews on mount
  useEffect(() => {
    let active = true
    remindersApi
      .reconcile()
      .catch(() => {})
      .finally(() => {
        if (active) setReconciledOnce(true)
      })
    return () => {
      active = false
    }
  }, [])

  const queryKey = `${reconciledOnce}|${reminderRefreshTick}|${localTick}|${displayTimeZone}|${search}|${typeFilter}|${priorityFilter}|${statusFilter}|${sortBy}|${order}|${page}`
  const [listState, setListState] = useState({ key: null, items: [], pagination: null, error: '' })
  const [summaryState, setSummaryState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (!reconciledOnce) return undefined
    const controller = new AbortController()
    const currentKey = queryKey

    remindersApi
      .list(
        {
          tz: displayTimeZone,
          search: search || undefined,
          type: typeFilter || undefined,
          priority: priorityFilter || undefined,
          status: statusFilter || undefined,
          sortBy,
          order,
          page,
          limit: 50,
        },
        { signal: controller.signal },
      )
      .then((res) =>
        setListState({
          key: currentKey,
          items: res.data || [],
          pagination: res.pagination || null,
          error: '',
        }),
      )
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setListState({
          key: currentKey,
          items: [],
          pagination: null,
          error: err?.message || 'Unable to load reminders.',
        })
      })

    return () => controller.abort()
  }, [queryKey, reconciledOnce, displayTimeZone, search, typeFilter, priorityFilter, statusFilter, sortBy, order, page])

  const summaryKey = `${reconciledOnce}|${reminderRefreshTick}|${localTick}|${displayTimeZone}`
  useEffect(() => {
    if (!reconciledOnce) return undefined
    const controller = new AbortController()
    const currentKey = summaryKey

    remindersApi
      .summary({ tz: displayTimeZone }, { signal: controller.signal })
      .then((res) => setSummaryState({ key: currentKey, data: res.data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 401) return
        setSummaryState({
          key: currentKey,
          data: null,
          error: err?.message || 'Unable to load summary.',
        })
      })

    return () => controller.abort()
  }, [summaryKey, reconciledOnce, displayTimeZone])

  const reloadAll = useCallback(() => {
    setLocalTick((t) => t + 1)
    if (triggerReminderRefresh) triggerReminderRefresh()
  }, [triggerReminderRefresh])

  const loading = !reconciledOnce || listState.key !== queryKey
  const items = listState.items
  const pagination = listState.pagination
  const error = loading ? '' : listState.error
  const summary = summaryState.data
  const counts = summary?.counts || { overdue: 0, dueToday: 0, upcoming: 0, snoozed: 0, completed: 0, dismissed: 0 }
  const suggestions = summary?.suggestions || []

  const hasFilters = Boolean(search || typeFilter || priorityFilter || statusFilter)
  const clearFilters = () => {
    setSearchInput('')
    setSearch('')
    setTypeFilter('')
    setPriorityFilter('')
    setStatusFilter('')
    setPage(1)
  }

  const handleOpenNew = (suggestionPrefill = null) => {
    setEditingReminder(null)
    setPrefill(suggestionPrefill)
    setFormOpen(true)
  }

  const handleOpenEdit = (rem) => {
    setPrefill(null)
    setEditingReminder(rem)
    setFormOpen(true)
  }

  const handleFormSubmit = async (payload) => {
    if (editingReminder?._id) {
      await remindersApi.update(editingReminder._id, payload)
      showToast('Reminder updated.')
    } else {
      const res = await remindersApi.create(payload)
      const pastWarn = res?.warnings?.some((w) => w.code === 'PAST_DUE')
      showToast(
        pastWarn ? 'Reminder created (scheduled in the past).' : 'Reminder created.',
        pastWarn ? 'warning' : 'success',
      )
    }
    setFormOpen(false)
    setEditingReminder(null)
    setPrefill(null)
    reloadAll()
  }

  const handleLifecycle = async (rem, action) => {
    if (busyId) return
    setBusyId(rem._id)
    try {
      await remindersApi.lifecycle(rem._id, {
        action,
        expectedVersion: rem.version ?? 0,
      })
      showToast(
        action === 'complete'
          ? 'Reminder marked completed.'
          : action === 'dismiss'
            ? 'Reminder dismissed.'
            : 'Reminder reopened.',
      )
      reloadAll()
    } catch (err) {
      showToast(err?.message || 'Unable to update reminder.', 'error')
      if (err?.status === 409) reloadAll()
    } finally {
      setBusyId(null)
    }
  }

  const handleSnoozeConfirm = async (payload) => {
    if (!snoozeTarget) return
    setBusyId(snoozeTarget._id)
    try {
      await remindersApi.snooze(snoozeTarget._id, payload)
      showToast('Reminder snoozed.')
      setSnoozeTarget(null)
      reloadAll()
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await remindersApi.remove(deleteTarget._id)
      showToast('Reminder deleted.')
      setDeleteTarget(null)
      reloadAll()
    } catch (err) {
      showToast(err?.message || 'Unable to delete reminder.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // Group visible reminders cleanly by derived display state
  const grouped = GROUP_ORDER.map((group) => ({
    group,
    rows: items.filter((item) => item.displayState === group),
  })).filter((g) => g.rows.length > 0)

  const summaryCards = [
    { label: 'Overdue', value: counts.overdue, filterVal: 'Overdue', accent: 'text-rose-700', bg: 'bg-rose-50', ring: 'border-rose-200/80' },
    { label: 'Due Today', value: counts.dueToday, filterVal: 'Due Today', accent: 'text-indigo-700', bg: 'bg-indigo-50', ring: 'border-indigo-200/80' },
    { label: 'Upcoming', value: counts.upcoming, filterVal: 'Upcoming', accent: 'text-blue-700', bg: 'bg-blue-50', ring: 'border-blue-200/80' },
    { label: 'Completed', value: counts.completed, filterVal: 'Completed', accent: 'text-emerald-700', bg: 'bg-emerald-50', ring: 'border-emerald-200/80' },
  ]

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Reminders &amp; Follow-ups</h2>
          <p className="text-xs text-slate-500">
            In-app reminders synced with application follow-ups and scheduled interviews.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Display timezone"
            value={displayTimeZone}
            onChange={(e) => setDisplayTimeZone(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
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
            onClick={() => handleOpenNew(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Reminder
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {summaryCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === card.filterVal ? '' : card.filterVal)
              setPage(1)
            }}
            className={`rounded-xl border bg-white p-4 text-left shadow-xs transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              statusFilter === card.filterVal ? `${card.ring} ring-1 ring-inset ring-indigo-300` : 'border-slate-200/80'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${card.accent}`}>
              {card.value}
            </p>
          </button>
        ))}
      </div>

      {/* Smart Follow-up Suggestions */}
      {suggestions.length > 0 && (
        <section
          aria-label="Smart follow-up suggestions"
          className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-4"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h3 className="text-xs font-semibold tracking-wide text-indigo-900 uppercase">
              Smart Suggestions (Recommendations Only)
            </h3>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {suggestions.slice(0, 4).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-indigo-100 bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">{s.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{s.reason}</p>
                </div>
                {s.prefill && (
                  <button
                    type="button"
                    onClick={() => handleOpenNew(s.prefill)}
                    className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    Create Reminder
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search title, notes, or company…"
            className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by state"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="">All states</option>
          {REMINDER_DISPLAY_STATES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="">All types</option>
          {REMINDER_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="">All priorities</option>
          {REMINDER_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort reminders"
          value={`${sortBy}:${order}`}
          onChange={(e) => {
            const [s, o] = e.target.value.split(':')
            setSortBy(s)
            setOrder(o)
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="effectiveDueAt:asc">Due soonest</option>
          <option value="effectiveDueAt:desc">Due latest</option>
          <option value="priority:desc">Highest priority</option>
          <option value="createdAt:desc">Newest created</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      {/* Main grouped list */}
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-rose-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-rose-900">{error}</p>
          <button
            type="button"
            onClick={reloadAll}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">
            {hasFilters ? 'No matching reminders' : 'No reminders yet'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {hasFilters
              ? 'Try adjusting or clearing your filters.'
              : 'Create a reminder or add follow-up dates to applications and interviews.'}
          </p>
          {!hasFilters && (
            <button
              type="button"
              onClick={() => handleOpenNew(null)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create First Reminder
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(({ group, rows }) => (
            <section key={group} aria-label={`${group} reminders`}>
              <div className="mb-2 flex items-center gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  {group}
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                  {rows.length}
                </span>
              </div>

              <ul className="space-y-2.5">
                {rows.map((rem) => {
                  const priorityStyle = getPriorityStyle(rem.priority)
                  const isBusy = busyId === rem._id
                  return (
                    <li
                      key={rem._id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getReminderStateBadgeClass(rem.displayState)}`}>
                            {rem.displayState}
                          </span>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityStyle.badge}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${priorityStyle.dot}`} aria-hidden="true" />
                            {rem.priority}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {rem.type}
                          </span>
                        </div>

                        <p className={`mt-1.5 text-sm font-semibold ${rem.status === 'Completed' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                          {rem.title}
                        </p>
                        {rem.description && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{rem.description}</p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            {formatInterviewDate(rem.effectiveDueAt, displayTimeZone)} at{' '}
                            {formatInterviewTime(rem.effectiveDueAt, displayTimeZone)}
                            {rem.snoozedUntil && rem.status === 'Pending' && (
                              <span className="text-violet-600"> (snoozed)</span>
                            )}
                          </span>

                          {rem.application?._id && (
                            <button
                              type="button"
                              onClick={() => openDetailModal(rem.application)}
                              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                            >
                              <Briefcase className="h-3 w-3" aria-hidden="true" />
                              {rem.application.company}
                            </button>
                          )}
                          {rem.interview?._id && (
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <CalendarDays className="h-3 w-3 text-slate-400" aria-hidden="true" />
                              {rem.interview.title}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {rem.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleLifecycle(rem, 'complete')}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Done
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setSnoozeTarget(rem)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              Snooze
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleLifecycle(rem, 'dismiss')}
                              aria-label="Dismiss reminder"
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLifecycle(rem, 'reopen')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reopen
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenEdit(rem)}
                          aria-label="Edit reminder"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(rem)}
                          aria-label="Delete reminder"
                          className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs">
          <span className="text-slate-500 tabular-nums">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} reminders)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrevPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <ReminderFormModal
          reminder={editingReminder}
          prefill={prefill}
          defaultTimeZone={displayTimeZone}
          onClose={() => {
            setFormOpen(false)
            setEditingReminder(null)
            setPrefill(null)
          }}
          onSubmit={handleFormSubmit}
        />
      )}

      {snoozeTarget && (
        <SnoozeModal
          reminder={snoozeTarget}
          displayTimeZone={displayTimeZone}
          busy={busyId === snoozeTarget._id}
          onClose={() => setSnoozeTarget(null)}
          onConfirm={handleSnoozeConfirm}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-rem-title"
        >
          <button
            type="button"
            aria-label="Close delete confirmation"
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 id="delete-rem-title" className="text-sm font-semibold text-slate-900">
              Delete Reminder?
            </h2>
            <p className="mt-1.5 text-xs text-slate-600">
              &ldquo;{deleteTarget.title}&rdquo; and its notifications will be removed. Linked
              applications and interviews will not be deleted.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteConfirm}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="reminders"
        initialFilters={statusFilter ? { status: statusFilter } : null}
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
