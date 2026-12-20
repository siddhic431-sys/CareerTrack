import { ArrowRight, CalendarDays, FileSpreadsheet, FileText, ListChecks, Plus, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'

export function QuickActions({ onAddClick }) {
  return (
    <section
      aria-label="Quick actions"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Quick Actions</h2>
      </div>

      <div className="mt-4 space-y-2.5">
        <button
          type="button"
          onClick={onAddClick}
          className="flex w-full items-center gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3 text-left transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <Plus className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Add Application</p>
            <p className="text-xs text-slate-500">Log a new role or saved job posting</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
        </button>

        <Link
          to="/applications"
          className="flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <ListChecks className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Manage Applications</p>
            <p className="text-xs text-slate-500">Search, filter, sort, and update statuses</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>

        <Link
          to="/interviews"
          className="flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Interview Calendar</p>
            <p className="text-xs text-slate-500">Schedule and track interview rounds</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>

        <Link
          to="/resumes"
          className="flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Resume Library</p>
            <p className="text-xs text-slate-500">Manage PDF &amp; DOCX versions</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>

        <Link
          to="/analyzer"
          className="flex w-full items-center gap-3 rounded-xl border border-violet-200/80 bg-violet-50/50 p-3 text-left transition-colors hover:bg-violet-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white shadow-xs">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Analyze Resume</p>
            <p className="text-xs text-slate-500">Compare resume alignment locally</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-violet-500" aria-hidden="true" />
        </Link>

        <Link
          to="/reports"
          className="flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Reports &amp; Exports</p>
            <p className="text-xs text-slate-500">Download CSVs or print progress reports</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}
