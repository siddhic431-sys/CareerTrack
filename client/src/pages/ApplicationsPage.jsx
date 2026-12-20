import { useCallback, useEffect, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { Download, Plus, Search, X } from 'lucide-react'
import { ApplicationsTable } from '../components/ApplicationsTable'
import { ExportModal } from '../components/exports/ExportModal'
import { FilterBar } from '../components/FilterBar'
import { APPLICATION_STATUSES } from '../constants/applications'
import { applicationsApi } from '../services/applications'

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  workMode: '',
  sortBy: 'createdAt',
  order: 'desc',
}

const PAGE_LIMIT = 10

export function ApplicationsPage() {
  const { refreshTick, triggerRefresh, openAddModal, openEditModal, openDetailModal, openDeleteModal, showToast } =
    useOutletContext()
  const [searchParams, setSearchParams] = useSearchParams()
  const [exportOpen, setExportOpen] = useState(false)

  const initialStatus = searchParams.get('status') || ''
  const validInitialStatus = APPLICATION_STATUSES.includes(initialStatus) ? initialStatus : ''

  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState({ ...DEFAULT_FILTERS, status: validInitialStatus })
  const [page, setPage] = useState(1)

  const listKey = `${refreshTick}|${filters.search}|${filters.status}|${filters.workMode}|${filters.sortBy}|${filters.order}|${page}`
  const [listState, setListState] = useState({
    key: null,
    data: [],
    pagination: null,
    error: '',
  })

  // Debounce search input
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === filters.search) return undefined

    const timer = setTimeout(() => {
      setFilters((prev) => ({ ...prev, search: trimmed }))
      setPage(1)
    }, 250)

    return () => clearTimeout(timer)
  }, [searchInput, filters.search])

  useEffect(() => {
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
        const items = res.data || []
        const pag = res.pagination || null
        // Step back cleanly if deleting the last item on a later page emptied it
        if (items.length === 0 && pag && pag.total > 0 && page > pag.totalPages) {
          setPage(pag.totalPages)
          return
        }
        setListState({ key: currentKey, data: items, pagination: pag, error: '' })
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
  }, [filters, page, listKey])

  const loading = listState.key !== listKey
  const applications = listState.data
  const pagination = listState.pagination
  const error = loading ? '' : listState.error

  const handleFilterChange = useCallback(
    (patch) => {
      setFilters((prev) => ({ ...prev, ...patch }))
      setPage(1)
      if ('status' in patch) {
        const next = new URLSearchParams(searchParams)
        if (patch.status) next.set('status', patch.status)
        else next.delete('status')
        setSearchParams(next, { replace: true })
      }
    },
    [searchParams, setSearchParams],
  )

  const handleClearFilters = useCallback(() => {
    setSearchInput('')
    setFilters(DEFAULT_FILTERS)
    setPage(1)
    setSearchParams({}, { replace: true })
  }, [setSearchParams])

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.status ||
      filters.workMode ||
      filters.sortBy !== DEFAULT_FILTERS.sortBy ||
      filters.order !== DEFAULT_FILTERS.order,
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-500">
            Search, filter, sort, and manage all of your job applications.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-72 sm:flex-none">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              role="searchbox"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search company, role, location…"
              aria-label="Search applications"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:hidden"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </button>
        </div>
      </div>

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
        loading={loading}
        error={error}
        hasActiveFilters={hasActiveFilters}
        onRetry={triggerRefresh}
        onView={openDetailModal}
        onEdit={openEditModal}
        onDelete={openDeleteModal}
        onAddClick={openAddModal}
        onClearFilters={handleClearFilters}
        onPageChange={setPage}
        showPagination
      />

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="applications"
        initialFilters={{
          search: filters.search,
          status: filters.status,
          workMode: filters.workMode,
        }}
        sortBy={filters.sortBy}
        order={filters.order}
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
