import { APPLICATION_STATUSES, SORT_OPTIONS, WORK_MODES } from '../constants/applications'
import { CloseIcon } from './Icons'

export function FilterBar({
  filters,
  hasActiveFilters,
  onFilterChange,
  onClearFilters,
  totalResults,
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs sm:p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-3">
          <label
            htmlFor="filter-status"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Status
          </label>
          <select
            id="filter-status"
            value={filters.status}
            onChange={(event) => onFilterChange({ status: event.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
          >
            <option value="">All statuses</option>
            {APPLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="filter-workmode"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Work mode
          </label>
          <select
            id="filter-workmode"
            value={filters.workMode}
            onChange={(event) => onFilterChange({ workMode: event.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
          >
            <option value="">All modes</option>
            {WORK_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="sort-by" className="mb-1 block text-xs font-medium text-slate-600">
            Sort by
          </label>
          <select
            id="sort-by"
            value={filters.sortBy}
            onChange={(event) => onFilterChange({ sortBy: event.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="sort-order" className="mb-1 block text-xs font-medium text-slate-600">
            Order
          </label>
          <select
            id="sort-order"
            value={filters.order}
            onChange={(event) => onFilterChange({ order: event.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 sm:col-span-2 lg:col-span-2 lg:justify-end">
          <span className="text-xs text-slate-500 tabular-nums lg:hidden">
            {totalResults} {totalResults === 1 ? 'result' : 'results'}
          </span>
          <button
            type="button"
            onClick={onClearFilters}
            disabled={!hasActiveFilters}
            className="inline-flex w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-400 lg:w-full"
          >
            <CloseIcon className="h-3.5 w-3.5" />
            Clear filters
          </button>
        </div>
      </div>

      {filters.search.trim() && (
        <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span>
            Matching search: <strong className="font-semibold text-slate-900">&ldquo;{filters.search.trim()}&rdquo;</strong>
          </span>
          <span className="text-slate-400">·</span>
          <span className="tabular-nums">
            {totalResults} {totalResults === 1 ? 'application' : 'applications'}
          </span>
        </div>
      )}
    </div>
  )
}
