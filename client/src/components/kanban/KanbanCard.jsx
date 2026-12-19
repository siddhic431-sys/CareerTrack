import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowRightLeft,
  Calendar,
  Eye,
  GripVertical,
  MapPin,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { APPLICATION_STATUSES } from '../../constants/applications'
import { formatDate } from '../../utils/format'
import { WorkModeBadge } from '../StatusBadge'

export function KanbanCard({
  application,
  moving = false,
  overlay = false,
  onView,
  onEdit,
  onDelete,
  onMoveStatus,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: application._id,
    data: { application },
    disabled: overlay || moving,
  })

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [menuOpen])

  const style =
    !overlay && transform ? { transform: CSS.Translate.toString(transform) } : undefined

  const targetStatuses = APPLICATION_STATUSES.filter((s) => s !== application.status)

  return (
    <article
      ref={overlay ? undefined : setNodeRef}
      style={style}
      aria-busy={moving}
      className={`group rounded-xl border bg-white p-3.5 transition-shadow ${
        overlay
          ? 'w-[272px] rotate-1 border-indigo-300 shadow-xl ring-2 ring-indigo-500/20'
          : isDragging
            ? 'border-dashed border-indigo-300 opacity-35'
            : moving
              ? 'border-indigo-200 opacity-70 shadow-xs'
              : 'border-slate-200/80 shadow-xs hover:border-slate-300 hover:shadow-sm'
      }`}
    >
      <div className="flex items-start gap-2">
        {!overlay && (
          <button
            type="button"
            aria-label={`Drag ${application.company} ${application.role}`}
            title="Drag to move (or use Move menu)"
            disabled={moving}
            {...listeners}
            {...attributes}
            className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:cursor-grabbing disabled:cursor-not-allowed"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => !overlay && onView(application)}
            className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <h4 className="truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
              {application.company}
            </h4>
            <p className="mt-0.5 truncate text-xs text-slate-600">{application.role}</p>
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <WorkModeBadge workMode={application.workMode} />
        {application.location && (
          <span className="inline-flex max-w-[140px] items-center gap-1 truncate text-[11px] text-slate-500">
            <MapPin className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate">{application.location}</span>
          </span>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3 w-3 text-slate-400" aria-hidden="true" />
          {formatDate(application.appliedDate || application.createdAt)}
        </span>
        {application.nextFollowUpDate && (
          <span className="inline-flex items-center gap-1 font-medium text-indigo-600">
            Follow-up: {formatDate(application.nextFollowUpDate)}
          </span>
        )}
      </div>

      {!overlay && (
        <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              disabled={moving}
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={`Move ${application.company} to another status`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
              <span>{moving ? 'Moving…' : 'Move'}</span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute bottom-full left-0 z-30 mb-1.5 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
              >
                <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                  Move to
                </p>
                {targetStatuses.map((status) => (
                  <button
                    key={status}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onMoveStatus(application, status)
                    }}
                    className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 focus:bg-indigo-50 focus:outline-none"
                  >
                    {status}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onView(application)}
              aria-label={`View ${application.company}`}
              title="View details"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(application)}
              aria-label={`Edit ${application.company}`}
              title="Edit application"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(application)}
              aria-label={`Delete ${application.company}`}
              title="Delete application"
              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
