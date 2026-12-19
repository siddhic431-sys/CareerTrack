import { formatDate } from '../utils/format'
import {
  AlertCircleIcon,
  BriefcaseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from './Icons'
import { StatusBadge, WorkModeBadge } from './StatusBadge'

function LoadingSkeleton() {
  return (
    <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Loading applications">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-56 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="hidden h-6 w-20 animate-pulse rounded-full bg-slate-100 sm:block" />
          <div className="hidden h-4 w-24 animate-pulse rounded bg-slate-100 md:block" />
          <div className="h-7 w-20 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  )
}

export function ApplicationsTable({
  applications,
  pagination,
  loading,
  error,
  hasActiveFilters,
  onRetry,
  onView,
  onEdit,
  onDelete,
  onAddClick,
  onClearFilters,
  onPageChange,
  showPagination = true,
}) {
  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-center">
        <AlertCircleIcon className="mx-auto h-8 w-8 text-rose-500" />
        <h3 className="mt-3 text-sm font-semibold text-rose-900">Failed to load applications</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-rose-700">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <RefreshIcon className="h-4 w-4" />
          Try again
        </button>
      </div>
    )
  }

  const startItem =
    pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0
  const endItem =
    pagination && pagination.total > 0
      ? Math.min(pagination.page * pagination.limit, pagination.total)
      : 0

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
      {loading ? (
        <LoadingSkeleton />
      ) : applications.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <BriefcaseIcon className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-sm font-semibold text-slate-900">
            {hasActiveFilters ? 'No matching applications' : 'No job applications yet'}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
            {hasActiveFilters
              ? 'Try adjusting or clearing your search and filters to see more results.'
              : 'Add your first application to start tracking interviews, offers, and follow-ups.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onAddClick}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <PlusIcon className="h-4 w-4" />
                Add Application
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/75 text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <th className="px-5 py-3">Company &amp; Role</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Applied</th>
                  <th className="px-4 py-3">Follow-up</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr key={app._id} className="transition-colors hover:bg-slate-50/70">
                    <td className="max-w-[260px] px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onView(app)}
                        className="group block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <p className="truncate font-medium text-slate-900 group-hover:text-indigo-600">
                          {app.company}
                        </p>
                        <p className="truncate text-xs text-slate-500">{app.role}</p>
                      </button>
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3.5 text-slate-600">
                      {app.location || '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <WorkModeBadge workMode={app.workMode} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={app.status} />
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 tabular-nums">
                      {formatDate(app.appliedDate)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 tabular-nums">
                      {formatDate(app.nextFollowUpDate)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onView(app)}
                          aria-label={`View ${app.company} ${app.role}`}
                          title="View details"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEdit(app)}
                          aria-label={`Edit ${app.company} ${app.role}`}
                          title="Edit application"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <EditIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(app)}
                          aria-label={`Delete ${app.company} ${app.role}`}
                          title="Delete application"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile card layout */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {applications.map((app) => (
              <li key={app._id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onView(app)}
                    className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <p className="truncate text-sm font-semibold text-slate-900">{app.company}</p>
                    <p className="truncate text-xs text-slate-600">{app.role}</p>
                  </button>
                  <StatusBadge status={app.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <WorkModeBadge workMode={app.workMode} />
                  {app.location && <span>{app.location}</span>}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                    <span>Applied: {formatDate(app.appliedDate)}</span>
                    <span>Follow-up: {formatDate(app.nextFollowUpDate)}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onView(app)}
                      aria-label={`View ${app.company}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                    >
                      <EyeIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(app)}
                      aria-label={`Edit ${app.company}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <EditIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(app)}
                      aria-label={`Delete ${app.company}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {/* Pagination footer */}
          {showPagination && pagination && pagination.total > 0 && (
            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-3 sm:flex-row">
              <p className="text-xs text-slate-500 tabular-nums">
                Showing <span className="font-medium text-slate-700">{startItem}</span>–
                <span className="font-medium text-slate-700">{endItem}</span> of{' '}
                <span className="font-medium text-slate-700">{pagination.total}</span>
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPageChange(pagination.page - 1)}
                  disabled={!pagination.hasPrevPage}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <ChevronLeftIcon className="h-3.5 w-3.5" />
                  Previous
                </button>
                <span className="px-2 text-xs font-medium text-slate-600 tabular-nums">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => onPageChange(pagination.page + 1)}
                  disabled={!pagination.hasNextPage}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  Next
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
