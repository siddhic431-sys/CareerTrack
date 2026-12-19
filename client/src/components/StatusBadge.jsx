import { getStatusBadgeStyle, getWorkModeBadgeClass } from '../constants/applications'

export function StatusBadge({ status }) {
  const style = getStatusBadgeStyle(status)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  )
}

export function WorkModeBadge({ workMode }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${getWorkModeBadgeClass(workMode)}`}
    >
      {workMode}
    </span>
  )
}
