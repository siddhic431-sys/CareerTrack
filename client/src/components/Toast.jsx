import { useEffect } from 'react'
import { AlertCircleIcon, CheckCircleIcon, CloseIcon } from './Icons'

export function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      onDismiss()
    }, 4500)
    return () => clearTimeout(timer)
  }, [toast, onDismiss])

  if (!toast) return null

  const isError = toast.type === 'error'
  const isWarning = toast.type === 'warning'

  return (
    <div
      className="fixed right-4 bottom-4 z-50 w-full max-w-sm pl-4 sm:right-6 sm:bottom-6"
      role="status"
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div
        className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${
          isError
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : isWarning
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-white text-slate-900'
        }`}
      >
        {isError ? (
          <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        ) : isWarning ? (
          <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        ) : (
          <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{toast.message}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded p-0.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
