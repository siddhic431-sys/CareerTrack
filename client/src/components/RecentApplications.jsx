import { ArrowRight, Eye, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '../utils/format'
import { EmptyState } from './EmptyState'
import { TableSkeleton } from './LoadingSkeleton'
import { StatusBadge } from './StatusBadge'

export function RecentApplications({
  applications = [],
  loading,
  error,
  onRetry,
  onView,
  onEdit,
  onAddClick,
}) {
  return (
    <section
      aria-label="Recent applications"
      className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Recent Applications</h2>
          <p className="mt-0.5 text-xs text-slate-500">Your 5 most recently added roles</p>
        </div>
        <Link
          to="/applications"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          View All Applications
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {error ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            Try again
          </button>
        </div>
      ) : loading ? (
        <TableSkeleton rows={5} />
      ) : applications.length === 0 ? (
        <div className="p-5">
          <EmptyState compact showTips={false} onAction={onAddClick} />
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[580px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-5 py-2.5">Company</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr key={app._id} className="transition-colors hover:bg-slate-50/70">
                    <td className="max-w-[160px] truncate px-5 py-3 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => onView(app)}
                        className="truncate text-left hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        {app.company}
                      </button>
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-slate-600">{app.role}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                      {formatDate(app.appliedDate || app.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={app.status} />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onView(app)}
                          aria-label={`View ${app.company} ${app.role}`}
                          title="View details"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEdit(app)}
                          aria-label={`Edit ${app.company} ${app.role}`}
                          title="Edit application"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-slate-100 sm:hidden">
            {applications.map((app) => (
              <li key={app._id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onView(app)}
                    className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <p className="truncate text-sm font-semibold text-slate-900">{app.company}</p>
                    <p className="truncate text-xs text-slate-500">{app.role}</p>
                  </button>
                  <StatusBadge status={app.status} />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                  <span className="tabular-nums">{formatDate(app.appliedDate || app.createdAt)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onView(app)}
                      aria-label={`View ${app.company}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(app)}
                      aria-label={`Edit ${app.company}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
