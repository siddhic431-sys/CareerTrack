import { useDroppable } from '@dnd-kit/core'
import { Plus } from 'lucide-react'
import { getStatusBadgeStyle } from '../../constants/applications'
import { KanbanCard } from './KanbanCard'

export function KanbanColumn({
  column,
  loadingMore,
  movingIds,
  onAddInStatus,
  onLoadMore,
  onView,
  onEdit,
  onDelete,
  onMoveStatus,
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column-${column.status}`,
    data: { status: column.status },
  })

  const style = getStatusBadgeStyle(column.status)

  return (
    <section
      ref={setNodeRef}
      aria-label={`${column.status} column (${column.total})`}
      className={`flex max-h-[calc(100vh-16rem)] min-h-[320px] w-[288px] shrink-0 flex-col rounded-2xl border transition-colors ${
        isOver
          ? 'border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-500/20'
          : 'border-slate-200/80 bg-slate-100/75'
      }`}
    >
      {/* Column Header */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: style.chartColor }}
            aria-hidden="true"
          />
          <h3 className="truncate text-xs font-semibold tracking-wide text-slate-800 uppercase">
            {column.status}
          </h3>
          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 tabular-nums">
            {column.total}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onAddInStatus(column.status)}
          aria-label={`Add application in ${column.status}`}
          title={`Add to ${column.status}`}
          className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-white hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      {/* Cards Area */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
        {column.items.length === 0 ? (
          <div
            className={`flex h-28 flex-col items-center justify-center rounded-xl border border-dashed px-3 text-center text-xs ${
              isOver
                ? 'border-indigo-400 bg-white/80 font-medium text-indigo-700'
                : 'border-slate-300/80 bg-white/50 text-slate-400'
            }`}
          >
            {isOver ? `Drop to move to ${column.status}` : 'Drop an application here'}
          </div>
        ) : (
          column.items.map((app) => (
            <KanbanCard
              key={app._id}
              application={app}
              moving={movingIds.has(app._id)}
              onView={onView}
              onEdit={onEdit}
              onDelete={onDelete}
              onMoveStatus={onMoveStatus}
            />
          ))
        )}

        {column.hasMore && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => onLoadMore(column.status)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
          >
            {loadingMore
              ? 'Loading…'
              : `Load more (${column.items.length} of ${column.total} shown)`}
          </button>
        )}
      </div>
    </section>
  )
}
