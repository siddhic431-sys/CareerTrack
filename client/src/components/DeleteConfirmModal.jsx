import { useEffect } from 'react'
import { AlertCircleIcon } from './Icons'

export function DeleteConfirmModal({ application, deleting, error, onCancel, onConfirm }) {
  useEffect(() => {
    if (!application) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !deleting) {
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [application, deleting, onCancel])

  if (!application) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      aria-describedby="delete-dialog-desc"
    >
      <button
        type="button"
        aria-label="Cancel deletion backdrop"
        onClick={() => !deleting && onCancel()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200">
            <AlertCircleIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="delete-dialog-title" className="text-base font-semibold text-slate-900">
              Delete application?
            </h2>
            <p id="delete-dialog-desc" className="mt-1.5 text-sm text-slate-600">
              This will permanently remove{' '}
              <strong className="font-semibold text-slate-900">{application.company}</strong> —{' '}
              <span>{application.role}</span> from CareerTrack. This action cannot be undone.
            </p>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex min-w-[100px] items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {deleting && (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  )
}
