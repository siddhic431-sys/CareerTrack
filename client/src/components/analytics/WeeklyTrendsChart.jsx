import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartSkeleton } from '../LoadingSkeleton'

function TrendTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const pt = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-slate-900">
        {pt.weekStart} → {pt.weekEnd}
        {pt.isPartial ? ' (partial week)' : ''}
      </p>
      <p className="mt-0.5 text-slate-600 tabular-nums">
        <span className="font-semibold text-indigo-600">{pt.count}</span>{' '}
        {pt.count === 1 ? 'application' : 'applications'}
      </p>
    </div>
  )
}

export function WeeklyTrendsChart({ trends = [], goal = 10, loading }) {
  const maxVal = Math.max(goal, ...trends.map((t) => t.count), 1)
  const hasAny = trends.some((t) => t.count > 0)

  return (
    <section
      aria-label="Weekly application trends"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Weekly Application Trends</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Last 8 ISO weeks (Mon–Sun UTC) · dashed line shows your goal ({goal}/wk)
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
          Live scope
        </span>
      </div>

      <div className="mt-4 flex-1">
        {loading ? (
          <ChartSkeleton heightClass="h-60" />
        ) : (
          <>
            <p className="sr-only">
              Weekly counts over the last 8 weeks:{' '}
              {trends.map((t) => `${t.label}: ${t.count}`).join(', ')}. Weekly goal is {goal}.
            </p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={[0, Math.ceil(maxVal * 1.15)]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<TrendTooltip />} cursor={{ fill: '#f8fafc' }} />
                  <ReferenceLine
                    y={goal}
                    stroke="#7c3aed"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
                    {trends.map((entry) => (
                      <Cell
                        key={entry.weekStart}
                        fill={
                          entry.isPartial
                            ? '#818cf8'
                            : entry.count >= goal
                              ? '#10b981'
                              : '#4f46e5'
                        }
                        fillOpacity={entry.isPartial ? 0.75 : 1}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" aria-hidden="true" />
                Completed week
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-400/80" aria-hidden="true" />
                Partial (current week)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
                Goal met
              </span>
              {!hasAny && <span className="ml-auto italic">No applications in last 8 weeks</span>}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
