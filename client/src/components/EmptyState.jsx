import { CheckCircle2, Plus } from 'lucide-react'

/**
 * Lightweight inline SVG illustration (CSP-safe, zero external assets).
 */
function EmptyFolderIllustration() {
  return (
    <svg
      className="mx-auto h-24 w-28 text-indigo-100"
      viewBox="0 0 120 96"
      fill="none"
      aria-hidden="true"
    >
      <rect x="14" y="20" width="92" height="62" rx="10" fill="currentColor" />
      <rect x="26" y="34" width="68" height="10" rx="5" fill="#ffffff" />
      <rect x="26" y="50" width="46" height="8" rx="4" fill="#ffffff" opacity="0.9" />
      <rect x="26" y="64" width="56" height="8" rx="4" fill="#ffffff" opacity="0.7" />
      <circle cx="94" cy="22" r="14" fill="#4f46e5" />
      <path d="M94 16v12M88 22h12" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function EmptyState({
  title = 'Start tracking your job search',
  description = 'Add your first application to unlock live activity charts, status insights, and follow-up reminders.',
  actionLabel = 'Add Your First Application',
  onAction,
  showTips = true,
  compact = false,
}) {
  return (
    <div
      className={`rounded-xl border border-dashed border-slate-300/90 bg-white text-center ${
        compact ? 'px-5 py-8' : 'px-6 py-12'
      }`}
    >
      {!compact && <EmptyFolderIllustration />}
      <h3 className="mt-3 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{description}</p>

      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {actionLabel}
        </button>
      )}

      {showTips && !compact && (
        <div className="mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-3 border-t border-slate-100 pt-6 text-left sm:grid-cols-3">
          {[
            'Save roles before applying so nothing slips through.',
            'Log applied dates to track 7 & 30-day momentum.',
            'Set follow-up dates to stay ahead of recruiters.',
          ].map((tip) => (
            <div
              key={tip}
              className="flex items-start gap-2 rounded-lg bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" aria-hidden="true" />
              <span>{tip}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
