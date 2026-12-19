import { useMemo } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { PieChart as PieChartIcon } from 'lucide-react'
import { APPLICATION_STATUSES, getStatusBadgeStyle } from '../constants/applications'
import { ChartSkeleton } from './LoadingSkeleton'

function DonutTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const entry = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="flex items-center gap-1.5 font-medium text-slate-900">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: entry.color }}
          aria-hidden="true"
        />
        {entry.name}
      </p>
      <p className="mt-0.5 text-slate-600 tabular-nums">
        {entry.value} ({entry.percent}%)
      </p>
    </div>
  )
}

export function StatusDistributionChart({ stats, loading, onSelectStatus }) {
  const total = stats?.total ?? 0

  const { slices, legendItems } = useMemo(() => {
    const byStatus = stats?.byStatus || {}
    const items = APPLICATION_STATUSES.map((status) => {
      const value = byStatus[status] ?? 0
      const color = getStatusBadgeStyle(status).chartColor || '#64748b'
      const percent = total > 0 ? Math.round((value / total) * 100) : 0
      return { name: status, value, color, percent }
    })
    return {
      slices: items.filter((item) => item.value > 0),
      legendItems: items,
    }
  }, [stats, total])

  return (
    <section
      aria-label="Application status distribution chart"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">Status Distribution</h2>
        <p className="mt-0.5 text-xs text-slate-500">Breakdown across all pipeline stages</p>
      </div>

      {loading ? (
        <div className="mt-4 flex-1">
          <ChartSkeleton heightClass="h-60" />
        </div>
      ) : total === 0 ? (
        <div className="mt-4 flex h-60 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
          <PieChartIcon className="h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-700">No status data yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Your stage breakdown appears as soon as you add an application.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col gap-4">
          <p className="sr-only">
            Total {total} applications:{' '}
            {slices.map((s) => `${s.name} ${s.value}`).join(', ')}.
          </p>

          <div className="relative h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={2}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {slices.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {total}
              </span>
              <span className="text-[11px] font-medium text-slate-500">Total</span>
            </div>
          </div>

          <ul className="grid grid-cols-2 gap-1.5" aria-label="Status legend">
            {legendItems.map((item) => (
              <li key={item.name}>
                <button
                  type="button"
                  onClick={() => onSelectStatus(item.name)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-slate-600">{item.name}</span>
                  </span>
                  <span className="font-semibold text-slate-800 tabular-nums">{item.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
