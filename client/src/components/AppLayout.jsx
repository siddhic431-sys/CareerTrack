import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { applicationsApi } from '../services/applications'
import { interviewsApi } from '../services/interviews'
import { remindersApi } from '../services/reminders'
import { ApplicationDetailModal } from './ApplicationDetailModal'
import { ApplicationFormModal } from './ApplicationFormModal'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { Header } from './Header'
import { InterviewFormModal } from './interviews/InterviewFormModal'
import { MobileNavigation } from './MobileNavigation'
import { ReminderFormModal } from './reminders/ReminderFormModal'
import { Sidebar } from './Sidebar'
import { Toast } from './Toast'

const ROUTE_TITLES = {
  '/dashboard': 'Dashboard',
  '/applications': 'Applications',
  '/kanban': 'Kanban Board',
  '/interviews': 'Interviews',
  '/reminders': 'Reminders',
  '/resumes': 'Resumes',
  '/analyzer': 'Resume Analyzer',
  '/analytics': 'Analytics',
  '/reports': 'Reports & Exports',
  '/settings': 'Settings',
}

export function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [interviewRefreshTick, setInterviewRefreshTick] = useState(0)
  const [reminderRefreshTick, setReminderRefreshTick] = useState(0)

  // Shared Schedule Interview modal (triggered from ApplicationDetailModal)
  const [scheduleAppId, setScheduleAppId] = useState(null)

  // Shared Add Reminder modal (triggered from ApplicationDetailModal / InterviewDetailModal)
  const [reminderTarget, setReminderTarget] = useState(null)

  // Shared Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingApp, setEditingApp] = useState(null)
  const [defaultNewStatus, setDefaultNewStatus] = useState('Saved')

  // Shared Detail modal (fetches live full record via GET /api/applications/:id)
  const [detailTargetId, setDetailTargetId] = useState(null)
  const [detailSeed, setDetailSeed] = useState(null)
  const [detailTick, setDetailTick] = useState(0)
  const [detailState, setDetailState] = useState({ key: null, data: null, error: '' })
  const detailKey = detailTargetId ? `${detailTargetId}|${detailTick}` : null

  // Shared Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  // Shared toast feedback
  const [toast, setToast] = useState(null)
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() })
  }, [])
  const dismissToast = useCallback(() => setToast(null), [])

  const triggerRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const triggerInterviewRefresh = useCallback(() => {
    setInterviewRefreshTick((tick) => tick + 1)
  }, [])

  const triggerReminderRefresh = useCallback(() => {
    setReminderRefreshTick((tick) => tick + 1)
  }, [])

  const openAddReminderModal = useCallback(({ applicationId = '', interviewId = '' } = {}) => {
    setReminderTarget({ applicationId, interviewId })
  }, [])

  const closeAddReminderModal = useCallback(() => {
    setReminderTarget(null)
  }, [])

  const handleAddReminderSubmit = useCallback(
    async (payload) => {
      const res = await remindersApi.create(payload)
      const pastWarn = res?.warnings?.some((w) => w.code === 'PAST_DUE')
      showToast(
        pastWarn ? 'Reminder created (scheduled in the past).' : 'Reminder created.',
        pastWarn ? 'warning' : 'success',
      )
      setReminderTarget(null)
      triggerReminderRefresh()
    },
    [showToast, triggerReminderRefresh],
  )

  const openScheduleInterviewModal = useCallback((applicationId) => {
    if (!applicationId) return
    setScheduleAppId(applicationId)
  }, [])

  const closeScheduleInterviewModal = useCallback(() => {
    setScheduleAppId(null)
  }, [])

  const handleScheduleInterviewSubmit = useCallback(
    async (payload) => {
      const res = await interviewsApi.create(payload)
      const overlap = res?.warnings?.find((w) => w.code === 'OVERLAP')
      showToast(
        overlap
          ? `Interview scheduled. Note: ${overlap.message}`
          : 'Interview scheduled successfully.',
        overlap ? 'warning' : 'success',
      )
      setScheduleAppId(null)
      triggerInterviewRefresh()
      triggerReminderRefresh()
    },
    [showToast, triggerInterviewRefresh, triggerReminderRefresh],
  )

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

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

  const detailLoading = Boolean(detailTargetId) && detailState.key !== detailKey
  const detailApp =
    detailState.key === detailKey && detailState.data ? detailState.data : detailSeed
  const detailError = detailLoading ? '' : detailState.error

  const openAddModal = useCallback((preselectedStatus) => {
    setEditingApp(null)
    setDefaultNewStatus(
      typeof preselectedStatus === 'string' && preselectedStatus ? preselectedStatus : 'Saved',
    )
    setFormOpen(true)
  }, [])

  const openEditModal = useCallback((app) => {
    setDetailTargetId(null)
    setDetailSeed(null)
    setEditingApp(app)
    setFormOpen(true)
  }, [])

  const closeFormModal = useCallback(() => {
    setFormOpen(false)
    setEditingApp(null)
    setDefaultNewStatus('Saved')
  }, [])

  const handleFormSubmit = useCallback(
    async (payload) => {
      if (editingApp?._id) {
        await applicationsApi.update(editingApp._id, payload)
        showToast('Application updated successfully.')
      } else {
        await applicationsApi.create(payload)
        showToast('Application added successfully.')
      }
      setFormOpen(false)
      setEditingApp(null)
      triggerRefresh()
      triggerReminderRefresh()
    },
    [editingApp, showToast, triggerRefresh, triggerReminderRefresh],
  )

  const openDetailModal = useCallback((app) => {
    setDetailSeed(app)
    setDetailTargetId(app._id)
  }, [])

  const closeDetailModal = useCallback(() => {
    setDetailTargetId(null)
    setDetailSeed(null)
  }, [])

  const openDeleteModal = useCallback((app) => {
    setDeleteError('')
    setDeleteTarget(app)
  }, [])

  const cancelDeleteModal = useCallback(() => {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteError('')
  }, [deleting])

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError('')

    try {
      await applicationsApi.remove(deleteTarget._id)
      if (detailTargetId === deleteTarget._id) {
        setDetailTargetId(null)
        setDetailSeed(null)
      }
      setDeleteTarget(null)
      showToast('Application deleted successfully.')
      triggerRefresh()
      triggerInterviewRefresh()
      triggerReminderRefresh()
    } catch (error) {
      setDeleteError(error?.message || 'Unable to delete application. Please try again.')
    } finally {
      setDeleting(false)
    }
  }, [deleteTarget, deleting, detailTargetId, showToast, triggerRefresh, triggerInterviewRefresh, triggerReminderRefresh])

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Dashboard'

  useEffect(() => {
    document.title = `${pageTitle} — CareerTrack`
  }, [pageTitle])

  const outletContext = {
    refreshTick,
    triggerRefresh,
    interviewRefreshTick,
    triggerInterviewRefresh,
    reminderRefreshTick,
    triggerReminderRefresh,
    openAddModal,
    openEditModal,
    openDetailModal,
    openDeleteModal,
    openScheduleInterviewModal,
    openAddReminderModal,
    showToast,
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`no-print hidden border-r border-slate-200/80 bg-white transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          user={user}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      <div className="no-print">
        <MobileNavigation
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          user={user}
          onLogout={handleLogout}
        />
      </div>

      <div
        className={`print-reset-layout flex min-h-screen flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        <Header
          title={pageTitle}
          user={user}
          onLogout={handleLogout}
          onAddClick={openAddModal}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          notificationRefreshTick={reminderRefreshTick}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={outletContext} />
        </main>
      </div>

      {formOpen && (
        <ApplicationFormModal
          key={editingApp?._id || `new-${defaultNewStatus}`}
          application={editingApp}
          initialStatus={defaultNewStatus}
          onClose={closeFormModal}
          onSubmit={handleFormSubmit}
        />
      )}

      <ApplicationDetailModal
        isOpen={Boolean(detailTargetId)}
        application={detailApp}
        loading={detailLoading}
        error={detailError}
        interviewRefreshTick={interviewRefreshTick}
        reminderRefreshTick={reminderRefreshTick}
        onScheduleInterview={openScheduleInterviewModal}
        onAddReminder={(appId) => openAddReminderModal({ applicationId: appId })}
        onRetry={() => setDetailTick((t) => t + 1)}
        onClose={closeDetailModal}
        onEdit={openEditModal}
        onDelete={openDeleteModal}
      />

      {scheduleAppId && (
        <InterviewFormModal
          defaultApplicationId={scheduleAppId}
          onClose={closeScheduleInterviewModal}
          onSubmit={handleScheduleInterviewSubmit}
        />
      )}

      {reminderTarget && (
        <ReminderFormModal
          defaultApplicationId={reminderTarget.applicationId}
          defaultInterviewId={reminderTarget.interviewId}
          onClose={closeAddReminderModal}
          onSubmit={handleAddReminderSubmit}
        />
      )}

      <DeleteConfirmModal
        application={deleteTarget}
        deleting={deleting}
        error={deleteError}
        onCancel={cancelDeleteModal}
        onConfirm={confirmDelete}
      />

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}
