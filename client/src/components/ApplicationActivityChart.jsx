import { useMemo, useState } from 'react'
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
import { ChartSkeleton } from './LoadingSkeleton'

const formatShortDate = (isoDate) => {
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return isoDate
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function ActivityTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-slate-900">{formatShortDate(point.date)}</p>
      <p className="mt-0.5 text-slate-600 tabular-nums">
        <span className="font-semibold text-indigo-600">{point.count}</span>{' '}
        {point.count === 1 ? 'application' : 'applications'}
      </p>
    </div>
  )
}

export function ApplicationActivityChart({ activity30d = [], loading }) {
  const [range, setRange] = useState(30)

  const chartData = useMemo(() => {
    const sliced = range === 7 ? activity30d.slice(-7) : activity30d
    return sliced.map((point) => ({
      ...point,
      label: formatShortDate(point.date),
    }))
  }, [activity30d, range])

  const windowTotal = useMemo(
    () => chartData.reduce((sum, item) => sum + item.count, 0),
    [chartData],
  )

  return (
    <section
      aria-label="Application activity chart"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Application Activity</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Daily count by applied date (falls back to date added) ·{' '}
            <span className="font-medium text-slate-700 tabular-nums">
              {windowTotal} in last {range}d
            </span>
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="group"
          aria-label="Activity time range"
        >
          {[7, 30].map((days) => {
            const active = range === days
            return (
              <button
                key={days}
                type="button"
                onClick={() => setRange(days)}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {days}d
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-4 flex-1">
        {loading ? (
          <ChartSkeleton heightClass="h-60" />
        ) : windowTotal === 0 ? (
          <div className="flex h-60 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
            <Activity className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No activity in the last {range} days
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Applications you add or log with an applied date will appear on this timeline.
            </p>
          </div>
        ) : (
          <>
            <p className="sr-only">
              {windowTotal} total applications recorded across the last {range} days.
            </p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ctActivityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    interval={range === 30 ? 4 : 0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<ActivityTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#ctActivityFill)"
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
