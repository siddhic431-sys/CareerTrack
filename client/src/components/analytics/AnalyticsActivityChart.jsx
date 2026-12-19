import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity } from 'lucide-react'
import { ChartSkeleton } from '../LoadingSkeleton'

function TooltipBox({ active, payload, granularity }) {
  if (!active || !payload?.length) return null
  const pt = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-slate-900">
        {granularity === 'week' ? `Week of ${pt.label}` : pt.label}
      </p>
      <p className="mt-0.5 text-slate-600 tabular-nums">
        <span className="font-semibold text-indigo-600">{pt.count}</span>{' '}
        {pt.count === 1 ? 'application' : 'applications'}
      </p>
    </div>
  )
}

export function AnalyticsActivityChart({ series = [], granularity = 'day', loading }) {
  const total = series.reduce((sum, p) => sum + p.count, 0)
  const interval = series.length > 45 ? Math.floor(series.length / 8) : series.length > 14 ? Math.floor(series.length / 6) : 0

  return (
    <section
      aria-label="Application activity chart"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">Application Activity</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {granularity === 'week' ? 'Weekly' : 'Daily'} counts in selected range ·{' '}
          <span className="font-medium text-slate-700 tabular-nums">{total} total</span>
        </p>
      </div>

      <div className="mt-4 flex-1">
        {loading ? (
          <ChartSkeleton heightClass="h-64" />
        ) : total === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
            <Activity className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No activity in this range</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Try expanding your date range or logging a new application.
            </p>
          </div>
        ) : (
          <>
            <p className="sr-only">
              {total} applications across {series.length} {granularity === 'week' ? 'weeks' : 'days'}.
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ctAnalyticsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    interval={interval}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<TooltipBox granularity={granularity} />} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#ctAnalyticsFill)"
                    activeDot={{ r: 5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
