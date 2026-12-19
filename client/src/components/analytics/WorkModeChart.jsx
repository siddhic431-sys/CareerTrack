import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartSkeleton } from '../LoadingSkeleton'

const MODE_COLORS = {
  Remote: '#0d9488',
  Hybrid: '#0284c7',
  Onsite: '#64748b',
  Unknown: '#a1a1aa',
}

function ModeTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const pt = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-slate-900">{pt.mode}</p>
      <p className="mt-0.5 text-slate-600 tabular-nums">
        {pt.count} ({pt.percent}%)
      </p>
    </div>
  )
}

export function WorkModeChart({ data = [], loading }) {
  const total = data.reduce((sum, item) => sum + item.count, 0)

  return (
    <section
      aria-label="Work mode distribution"
      className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">Work Mode Distribution</h2>
        <p className="mt-0.5 text-xs text-slate-500">Selected range breakdown</p>
      </div>

      <div className="mt-4 flex-1">
        {loading ? (
          <ChartSkeleton heightClass="h-52" />
        ) : total === 0 ? (
          <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500">
            No work mode data in the selected range.
          </div>
        ) : (
          <>
            <p className="sr-only">
              {data.map((m) => `${m.mode}: ${m.count} (${m.percent}%)`).join(', ')}.
            </p>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="mode"
                    width={64}
                    tick={{ fontSize: 12, fill: '#334155' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<ModeTooltip />} cursor={{ fill: '#f8fafc' }} />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={28}>
                    {data.map((entry) => (
                      <Cell key={entry.mode} fill={MODE_COLORS[entry.mode] || '#64748b'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
