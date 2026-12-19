import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApplicationDetailModal } from '../components/ApplicationDetailModal'
import { ApplicationFormModal } from '../components/ApplicationFormModal'
import { ApplicationsTable } from '../components/ApplicationsTable'
import { DeleteConfirmModal } from '../components/DeleteConfirmModal'
import { FilterBar } from '../components/FilterBar'
import { ArrowRightIcon } from '../components/Icons'
import { SettingsView } from '../components/SettingsView'
import { Sidebar } from '../components/Sidebar'
import { StatsGrid } from '../components/StatsGrid'
import { Toast } from '../components/Toast'
import { TopBar } from '../components/TopBar'
import { useAuth } from '../hooks/useAuth'
import { applicationsApi } from '../services/applications'

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  workMode: '',
  sortBy: 'createdAt',
  order: 'desc',
}

const PAGE_LIMIT = 10
const RECENT_LIMIT = 5

export function DashboardPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const firstName = user?.name?.trim()?.split(/\s+/)[0] || ''

  const [activeView, setActiveView] = useState('dashboard')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Search input (immediate UI) and debounced query value (sent to API)
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [page, setPage] = useState(1)
  const [refreshTick, setRefreshTick] = useState(0)

  // Dashboard statistics state (derived loading via request key avoids cascading renders)
  const [statsState, setStatsState] = useState({ key: null, data: null, error: '' })
  const statsKey = String(refreshTick)

  // Applications list state
  const [listState, setListState] = useState({
    key: null,
    data: [],
    pagination: null,
    error: '',
  })
  const listKey = `${refreshTick}|${filters.search}|${filters.status}|${filters.workMode}|${filters.sortBy}|${filters.order}|${page}`

  // Recent applications on Dashboard
  const [recentState, setRecentState] = useState({ key: null, data: [], error: '' })
  const recentKey = `dashboard|${refreshTick}`

  // Add / Edit modal state
  const [formOpen, setFormOpen] = useState(false)
  const [editingApp, setEditingApp] = useState(null)

  // Detail modal state (fetched live via GET /api/applications/:id)
  const [detailTargetId, setDetailTargetId] = useState(null)
  const [detailSeed, setDetailSeed] = useState(null)
  const [detailTick, setDetailTick] = useState(0)
  const [detailState, setDetailState] = useState({ key: null, data: null, error: '' })
  const detailKey = detailTargetId ? `${detailTargetId}|${detailTick}` : null

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  // Toast feedback
  const [toast, setToast] = useState(null)
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() })
  }, [])
  const dismissToast = useCallback(() => setToast(null), [])

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

  // Debounce top-bar search input into filters.search
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === filters.search) return undefined

    const timer = setTimeout(() => {
      setFilters((prev) => ({ ...prev, search: trimmed }))
      setPage(1)
    }, 250)

    return () => clearTimeout(timer)
  }, [searchInput, filters.search])

  // Load real user-scoped dashboard statistics
  useEffect(() => {
    const controller = new AbortController()
    const currentKey = statsKey

    applicationsApi
      .getStats({ signal: controller.signal })
      .then((res) => {
        setStatsState({ key: currentKey, data: res.data, error: '' })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setStatsState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to load statistics.',
        })
      })

    return () => controller.abort()
  }, [statsKey])

  // Load recent applications for Dashboard view
  useEffect(() => {
    if (activeView !== 'dashboard') return undefined
    const controller = new AbortController()
    const currentKey = recentKey

    applicationsApi
      .list(
        { sortBy: 'createdAt', order: 'desc', page: 1, limit: RECENT_LIMIT },
        { signal: controller.signal },
      )
      .then((res) => {
        setRecentState({ key: currentKey, data: res.data || [], error: '' })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setRecentState({
          key: currentKey,
          data: [],
          error: error?.message || 'Unable to load recent applications.',
        })
      })

    return () => controller.abort()
  }, [activeView, recentKey])

  // Load full filtered/sorted/paginated list for Applications view
  useEffect(() => {
    if (activeView !== 'applications') return undefined
    const controller = new AbortController()
    const currentKey = listKey

    applicationsApi
      .list(
        {
          search: filters.search,
          status: filters.status,
          workMode: filters.workMode,
          sortBy: filters.sortBy,
          order: filters.order,
          page,
          limit: PAGE_LIMIT,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        setListState({
          key: currentKey,
          data: res.data || [],
          pagination: res.pagination || null,
          error: '',
        })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setListState({
          key: currentKey,
          data: [],
          pagination: null,
          error: error?.message || 'Unable to load applications.',
        })
      })

    return () => controller.abort()
  }, [activeView, filters, page, listKey])

  // Fetch full application details via GET /api/applications/:id when modal opens
  useEffect(() => {
    if (!detailTargetId || !detailKey) return undefined
    const controller = new AbortController()
    const currentKey = detailKey

    applicationsApi
      .getById(detailTargetId, { signal: controller.signal })
      .then((res) => {
        setDetailState({ key: currentKey, data: res.data, error: '' })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || error?.status === 401) return
        setDetailState({
          key: currentKey,
          data: null,
          error: error?.message || 'Unable to load application details.',
        })
      })

    return () => controller.abort()
  }, [detailTargetId, detailKey])

  // Derived view state
  const statsLoading = statsState.key !== statsKey
  const stats = statsState.data
  const statsError = statsLoading ? '' : statsState.error

  const listLoading = activeView === 'applications' && listState.key !== listKey
  const applications = listState.data
  const pagination = listState.pagination
  const listError = listLoading ? '' : listState.error

  const recentLoading = activeView === 'dashboard' && recentState.key !== recentKey
  const recentApps = recentState.data
  const recentError = recentLoading ? '' : recentState.error

  const detailLoading = Boolean(detailTargetId) && detailState.key !== detailKey
  const detailApp =
    detailState.key === detailKey && detailState.data ? detailState.data : detailSeed
  const detailError = detailLoading ? '' : detailState.error

  const triggerRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const handleSearchChange = useCallback(
    (value) => {
      setSearchInput(value)
      if (value.trim() && activeView !== 'applications') {
        setActiveView('applications')
      }
    },
    [activeView],
  )

  const handleFilterChange = useCallback((patch) => {
    setFilters((prev) => ({ ...prev, ...patch }))
    setPage(1)
  }, [])

  const handleClearFilters = useCallback(() => {
    setSearchInput('')
    setFilters(DEFAULT_FILTERS)
    setPage(1)
  }, [])

  const handleStatCardClick = useCallback((status) => {
    setSearchInput('')
    setFilters({ ...DEFAULT_FILTERS, status })
    setPage(1)
    setActiveView('applications')
  }, [])

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.status ||
      filters.workMode ||
      filters.sortBy !== DEFAULT_FILTERS.sortBy ||
      filters.order !== DEFAULT_FILTERS.order,
  )

  const handleOpenAdd = useCallback(() => {
    setEditingApp(null)
    setFormOpen(true)
  }, [])

  const handleOpenEdit = useCallback((app) => {
    setDetailTargetId(null)
    setDetailSeed(null)
    setEditingApp(app)
    setFormOpen(true)
  }, [])

  const handleCloseForm = useCallback(() => {
    setFormOpen(false)
    setEditingApp(null)
  }, [])

  const handleFormSubmit = useCallback(
    async (payload) => {
      if (editingApp?._id) {
        await applicationsApi.update(editingApp._id, payload)
        showToast('Application updated successfully.')
      } else {
        await applicationsApi.create(payload)
        showToast('Application added successfully.')
        setPage(1)
      }
      setFormOpen(false)
      setEditingApp(null)
      triggerRefresh()
    },
    [editingApp, showToast, triggerRefresh],
  )

  const handleOpenDetail = useCallback((app) => {
    setDetailSeed(app)
    setDetailTargetId(app._id)
  }, [])

  const handleCloseDetail = useCallback(() => {
    setDetailTargetId(null)
    setDetailSeed(null)
  }, [])

  const handleOpenDelete = useCallback((app) => {
    setDeleteError('')
    setDeleteTarget(app)
  }, [])

  const handleCancelDelete = useCallback(() => {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteError('')
  }, [deleting])

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError('')

    try {
      await applicationsApi.remove(deleteTarget._id)
      const deletedId = deleteTarget._id

      if (detailTargetId === deletedId) {
        setDetailTargetId(null)
        setDetailSeed(null)
      }

      if (activeView === 'applications' && applications.length === 1 && page > 1) {
        setPage((prev) => prev - 1)
      } else {
        triggerRefresh()
      }

      setDeleteTarget(null)
      showToast('Application deleted successfully.')
    } catch (error) {
      setDeleteError(error?.message || 'Unable to delete application. Please try again.')
    } finally {
      setDeleting(false)
    }
  }, [
    deleteTarget,
    deleting,
    detailTargetId,
    activeView,
    applications.length,
    page,
    triggerRefresh,
    showToast,
  ])

  const viewMeta = {
    dashboard: {
      title: 'Dashboard',
      subtitle: firstName
        ? `Welcome back, ${firstName} — here is your job search overview`
        : 'Overview of your job search pipeline and recent activity',
    },
    applications: {
      title: 'Applications',
      subtitle: 'Search, filter, update, and manage every job application',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Account security and backend connection details',
    },
  }

  const currentMeta = viewMeta[activeView] || viewMeta.dashboard

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <TopBar
          title={currentMeta.title}
          subtitle={currentMeta.subtitle}
          user={user}
          onLogout={handleLogout}
          searchValue={searchInput}
          onSearchChange={handleSearchChange}
          onAddClick={handleOpenAdd}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeView === 'dashboard' && (
            <div className="space-y-6">
              <StatsGrid
                stats={stats}
                loading={statsLoading}
                error={statsError}
                onRetry={triggerRefresh}
                onFilterByStatus={handleStatCardClick}
              />

              <section aria-label="Recent applications" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Recent Applications</h2>
                    <p className="text-xs text-slate-500">
                      Your 5 most recently added job applications
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveView('applications')}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    View all
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                </div>

                <ApplicationsTable
                  applications={recentApps}
                  pagination={null}
                  loading={recentLoading}
                  error={recentError}
                  hasActiveFilters={false}
                  onRetry={triggerRefresh}
                  onView={handleOpenDetail}
                  onEdit={handleOpenEdit}
                  onDelete={handleOpenDelete}
                  onAddClick={handleOpenAdd}
                  onClearFilters={handleClearFilters}
                  onPageChange={setPage}
                  showPagination={false}
                />
              </section>
            </div>
          )}

          {activeView === 'applications' && (
            <div className="space-y-4">
              <FilterBar
                filters={filters}
                hasActiveFilters={hasActiveFilters}
                onFilterChange={handleFilterChange}
                onClearFilters={handleClearFilters}
                totalResults={pagination?.total ?? applications.length}
              />

              <ApplicationsTable
                applications={applications}
                pagination={pagination}
                loading={listLoading}
                error={listError}
                hasActiveFilters={hasActiveFilters}
                onRetry={triggerRefresh}
                onView={handleOpenDetail}
                onEdit={handleOpenEdit}
                onDelete={handleOpenDelete}
                onAddClick={handleOpenAdd}
                onClearFilters={handleClearFilters}
                onPageChange={setPage}
                showPagination
              />
            </div>
          )}

          {activeView === 'settings' && <SettingsView user={user} />}
        </main>
      </div>

      {formOpen && (
        <ApplicationFormModal
          key={editingApp?._id || 'new'}
          application={editingApp}
          onClose={handleCloseForm}
          onSubmit={handleFormSubmit}
        />
      )}

      <ApplicationDetailModal
        isOpen={Boolean(detailTargetId)}
        application={detailApp}
        loading={detailLoading}
        error={detailError}
        onRetry={() => setDetailTick((t) => t + 1)}
        onClose={handleCloseDetail}
        onEdit={handleOpenEdit}
        onDelete={handleOpenDelete}
      />

      <DeleteConfirmModal
        application={deleteTarget}
        deleting={deleting}
        error={deleteError}
        onCancel={handleCancelDelete}
        onConfirm={handleConfirmDelete}
      />

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}
