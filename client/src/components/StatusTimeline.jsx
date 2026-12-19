import { ArrowRight, Clock, Info } from 'lucide-react'
import { formatDateTime } from '../utils/format'
import { StatusBadge } from './StatusBadge'

const SOURCE_LABELS = {
  created: 'Created',
  edit: 'Edited',
  kanban: 'Kanban move',
  status_api: 'Status update',
  baseline: 'Baseline snapshot',
}

export function StatusTimeline({ history, loading, error }) {
  return (
    <section aria-label="Status history timeline">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Status History
        </h3>
        {history?.currentStatus && <StatusBadge status={history.currentStatus} />}
      </div>

      {loading ? (
        <div className="mt-2.5 space-y-2.5" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : error ? (
        <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      ) : (
        <div className="mt-2.5 space-y-3">
          {history?.isLegacy && (
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                Status history is tracked from when transition tracking began. Earlier stage
                changes are not available.
              </span>
            </div>
          )}

          {(!history?.events || history.events.length === 0) ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-500">
              No transition events recorded yet. Move or update status to start tracking history.
            </p>
          ) : (
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {history.events.map((event) => (
                <li key={event._id} className="relative">
                  <span
                    className={`absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      event.isBaseline ? 'bg-slate-400' : 'bg-indigo-500'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="rounded-lg border border-slate-100 bg-white px-3 py-2.5 shadow-2xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {event.fromStatus ? (
                        <>
                          <StatusBadge status={event.fromStatus} />
                          <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        </>
                      ) : null}
                      <StatusBadge status={event.toStatus} />
                      <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {SOURCE_LABELS[event.source] || event.source}
                      </span>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{formatDateTime(event.transitionedAt)}</span>
                      {event.isBaseline && (
                        <span className="ml-1 text-slate-500">· snapshot when tracking began</span>
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
