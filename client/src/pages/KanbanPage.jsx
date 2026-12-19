import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { AlertCircle, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { KanbanCard } from '../components/kanban/KanbanCard'
import { KanbanColumn } from '../components/kanban/KanbanColumn'
import { APPLICATION_STATUSES, WORK_MODES } from '../constants/applications'
import { applicationsApi } from '../services/applications'

const DEFAULT_LIMIT_PER_COLUMN = 25

export function KanbanPage() {
  const {
    refreshTick,
    triggerRefresh,
    openAddModal,
    openEditModal,
    openDetailModal,
    openDeleteModal,
    showToast,
  } = useOutletContext()

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [workMode, setWorkMode] = useState('')
  const [sortBy, setSortBy] = useState('updatedAt')
  const [order, setOrder] = useState('desc')
  const [hiddenStatuses, setHiddenStatuses] = useState(() => new Set())

  const queryKey = `${refreshTick}|${search}|${workMode}|${sortBy}|${order}`
  const [boardState, setBoardState] = useState({
    key: null,
    columns: [],
    totalApplications: 0,
    error: '',
  })

  const [activeCard, setActiveCard] = useState(null)
  const [movingIds, setMovingIds] = useState(() => new Set())
  const [loadingMoreCols, setLoadingMoreCols] = useState(() => new Set())

  // Debounce search
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === search) return undefined
    const timer = setTimeout(() => setSearch(trimmed), 250)
    return () => clearTimeout(timer)
  }, [searchInput, search])

  // Load owner-scoped board
  useEffect(() => {
    const controller = new AbortController()
    const currentKey = queryKey

    applicationsApi
      .getBoard(
        { search, workMode, sortBy, order, limitPerColumn: DEFAULT_LIMIT_PER_COLUMN },
        { signal: controller.signal },
      )
      .then((res) => {
        setBoardState({
          key: currentKey,
          columns: res.data?.columns || [],
          totalApplications: res.data?.totalApplications ?? 0,
          error: '',
        })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setBoardState({
          key: currentKey,
          columns: [],
          totalApplications: 0,
          error: error?.message || 'Unable to load Kanban board.',
        })
      })

    return () => controller.abort()
  }, [queryKey, search, workMode, sortBy, order])

  const loading = boardState.key !== queryKey
  const columns = boardState.columns
  const error = loading ? '' : boardState.error

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )

  const announcements = useMemo(
    () => ({
      onDragStart({ active }) {
        const app = active.data.current?.application
        return app ? `Picked up ${app.company} — ${app.role}.` : 'Picked up application.'
      },
      onDragOver({ over }) {
        const colStatus = over?.data.current?.status
        return colStatus ? `Over ${colStatus} column.` : undefined
      },
      onDragEnd({ active, over }) {
        const app = active.data.current?.application
        const colStatus = over?.data.current?.status
        if (!colStatus) return 'Drag cancelled. Application returned to original column.'
        return app ? `Dropped ${app.company} into ${colStatus}.` : `Dropped into ${colStatus}.`
      },
      onDragCancel() {
        return 'Drag cancelled. Application returned to original column.'
      },
    }),
    [],
  )

  const moveApplicationStatus = useCallback(
    async (application, targetStatus, source = 'kanban') => {
      if (!application || application.status === targetStatus) return
      if (movingIds.has(application._id)) return

      const previousStatus = application.status
      const expectedVersion =
        typeof application.statusVersion === 'number' ? application.statusVersion : 0

      // Snapshot for optimistic rollback
      const previousColumns = boardState.columns

      // Optimistic move
      setMovingIds((prev) => new Set(prev).add(application._id))
      setBoardState((prev) => ({
        ...prev,
        columns: prev.columns.map((col) => {
          if (col.status === previousStatus) {
            const nextItems = col.items.filter((item) => item._id !== application._id)
            return {
              ...col,
              items: nextItems,
              loaded: nextItems.length,
              total: Math.max(0, col.total - 1),
            }
          }
          if (col.status === targetStatus) {
            const nextApp = { ...application, status: targetStatus }
            const nextItems = [nextApp, ...col.items]
            return {
              ...col,
              items: nextItems,
              loaded: nextItems.length,
              total: col.total + 1,
            }
          }
          return col
        }),
      }))

      try {
        const res = await applicationsApi.updateStatus(application._id, {
          status: targetStatus,
          expectedStatus: previousStatus,
          expectedVersion,
          source,
        })

        // Reconcile card with authoritative server document (including updated statusVersion)
        const updatedDoc = res.data
        setBoardState((prev) => ({
          ...prev,
          columns: prev.columns.map((col) =>
            col.status === targetStatus
              ? {
                  ...col,
                  items: col.items.map((item) => (item._id === updatedDoc._id ? updatedDoc : item)),
                }
              : col,
          ),
        }))
        showToast(`Moved ${application.company} to ${targetStatus}.`)
      } catch (err) {
        // Roll back immediately on failure
        setBoardState((prev) => ({ ...prev, columns: previousColumns }))
        if (err?.status === 409) {
          showToast(
            err.message || 'This application was modified elsewhere. Refreshing board.',
            'error',
          )
          triggerRefresh()
        } else if (err?.status !== 401) {
          showToast(err?.message || 'Unable to move application. Please try again.', 'error')
        }
      } finally {
        setMovingIds((prev) => {
          const next = new Set(prev)
          next.delete(application._id)
          return next
        })
      }
    },
    [boardState.columns, movingIds, showToast, triggerRefresh],
  )

  const handleDragStart = (event) => {
    setActiveCard(event.active.data.current?.application || null)
  }

  const handleDragEnd = (event) => {
    const { active, over } = event
    setActiveCard(null)
    if (!over) return

    const app = active.data.current?.application
    const targetStatus = over.data.current?.status
    if (!app || !targetStatus || app.status === targetStatus) return

    moveApplicationStatus(app, targetStatus, 'kanban')
  }

  const handleLoadMore = async (status) => {
    const col = columns.find((c) => c.status === status)
    if (!col || loadingMoreCols.has(status)) return

    setLoadingMoreCols((prev) => new Set(prev).add(status))
    try {
      const res = await applicationsApi.getBoard({
        status,
        offset: col.items.length,
        limitPerColumn: DEFAULT_LIMIT_PER_COLUMN,
        search,
        workMode,
        sortBy,
        order,
      })
      const extra = res.data?.items || []
      setBoardState((prev) => ({
        ...prev,
        columns: prev.columns.map((c) => {
          if (c.status !== status) return c
          const existingIds = new Set(c.items.map((item) => item._id))
          const merged = [...c.items, ...extra.filter((item) => !existingIds.has(item._id))]
          return {
            ...c,
            total: res.data?.total ?? c.total,
            items: merged,
            loaded: merged.length,
            hasMore: res.data?.hasMore ?? false,
          }
        }),
      }))
    } catch (err) {
      if (err?.status !== 401) {
        showToast(err?.message || `Unable to load more ${status} applications.`, 'error')
      }
    } finally {
      setLoadingMoreCols((prev) => {
        const next = new Set(prev)
        next.delete(status)
        return next
      })
    }
  }

  const toggleColumnVisibility = (status) => {
    setHiddenStatuses((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else if (APPLICATION_STATUSES.length - next.size > 1) next.add(status)
      return next
    })
  }

  const hasActiveFilters = Boolean(
    search || workMode || sortBy !== 'updatedAt' || order !== 'desc' || hiddenStatuses.size > 0,
  )

  const handleClearFilters = () => {
    setSearchInput('')
    setSearch('')
    setWorkMode('')
    setSortBy('updatedAt')
    setOrder('desc')
    setHiddenStatuses(new Set())
  }

  const visibleColumns = columns.filter((col) => !hiddenStatuses.has(col.status))

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label htmlFor="kanban-search" className="mb-1 block text-xs font-medium text-slate-600">
              Search
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="kanban-search"
                type="text"
                role="searchbox"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Company or job title…"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="kanban-mode" className="mb-1 block text-xs font-medium text-slate-600">
              Work mode
            </label>
            <select
              id="kanban-mode"
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            >
              <option value="">All modes</option>
              {WORK_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="kanban-sort" className="mb-1 block text-xs font-medium text-slate-600">
              Sort by
            </label>
            <select
              id="kanban-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            >
              <option value="updatedAt">Last updated</option>
              <option value="appliedDate">Applied date</option>
              <option value="createdAt">Date added</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="kanban-order" className="mb-1 block text-xs font-medium text-slate-600">
              Order
            </label>
            <select
              id="kanban-order"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              disabled={!hasActiveFilters}
              onClick={handleClearFilters}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-400"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        </div>

        {/* Column Visibility Toggles */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <span className="mr-1 text-[11px] font-medium text-slate-500">Columns:</span>
          {APPLICATION_STATUSES.map((status) => {
            const visible = !hiddenStatuses.has(status)
            return (
              <button
                key={status}
                type="button"
                aria-pressed={visible}
                onClick={() => toggleColumnVisibility(status)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  visible
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200'
                    : 'bg-slate-100 text-slate-400 hover:text-slate-600'
                }`}
              >
                {status}
              </button>
            )
          })}
          <span className="ml-auto text-[11px] text-slate-400">
            Drag cards or use each card&apos;s <strong className="font-medium text-slate-500">Move</strong> menu
          </span>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-7 w-7 text-rose-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-rose-900">Unable to load Kanban board</p>
          <p className="mt-1 text-xs text-rose-700">{error}</p>
          <button
            type="button"
            onClick={triggerRefresh}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="flex gap-4 overflow-x-auto pb-3" aria-busy="true" aria-label="Loading board">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-96 w-[288px] shrink-0 animate-pulse rounded-2xl border border-slate-200 bg-slate-100/80"
            />
          ))}
        </div>
      ) : boardState.totalApplications === 0 && !search && !workMode ? (
        <EmptyState onAction={() => openAddModal('Saved')} />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          accessibility={{ announcements }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveCard(null)}
        >
          {/* Board horizontal scroll container (prevents page-level overflow) */}
          <div className="flex gap-4 overflow-x-auto pb-4">
            {visibleColumns.map((col) => (
              <KanbanColumn
                key={col.status}
                column={col}
                loadingMore={loadingMoreCols.has(col.status)}
                movingIds={movingIds}
                onAddInStatus={(status) => openAddModal(status)}
                onLoadMore={handleLoadMore}
                onView={openDetailModal}
                onEdit={openEditModal}
                onDelete={openDeleteModal}
                onMoveStatus={(app, target) => moveApplicationStatus(app, target, 'kanban')}
              />
            ))}
          </div>

          <DragOverlay>
            {activeCard ? <KanbanCard application={activeCard} overlay /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  )
}
