export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  iconBg = 'bg-slate-100 text-slate-600',
  valueClass = 'text-slate-900',
  accentClass = 'bg-indigo-500',
  onClick,
}) {
  const Component = onClick ? 'button' : 'div'

  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group relative overflow-hidden rounded-xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all ${
        onClick
          ? 'hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500'
          : ''
      }`}
    >
      <span className={`absolute inset-x-0 top-0 h-0.5 ${accentClass}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700">{label}</p>
        {Icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg}`}
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <p className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${valueClass}`}>
        {value}
      </p>
      {hint && <p className="mt-1 truncate text-[11px] text-slate-400">{hint}</p>}
    </Component>
  )
}
