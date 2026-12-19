import { AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react'

const TONE_STYLES = {
  success: {
    wrap: 'border-emerald-200/80 bg-emerald-50/60',
    iconBg: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  warning: {
    wrap: 'border-amber-200/80 bg-amber-50/60',
    iconBg: 'text-amber-600',
    Icon: AlertTriangle,
  },
  info: {
    wrap: 'border-indigo-200/70 bg-indigo-50/50',
    iconBg: 'text-indigo-600',
    Icon: Info,
  },
  neutral: {
    wrap: 'border-slate-200/80 bg-slate-50/70',
    iconBg: 'text-slate-500',
    Icon: Sparkles,
  },
}

export function SmartInsightsCard({ insights = [], loading }) {
  return (
    <section
      aria-label="Rule-based insights"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-violet-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Smart Insights</h2>
        </div>
        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700 ring-1 ring-inset ring-violet-200">
          Rule-based
        </span>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {insights.map((item) => {
            const style = TONE_STYLES[item.tone] || TONE_STYLES.neutral
            const Icon = style.Icon
            return (
              <li key={item.id} className={`flex items-start gap-3 rounded-xl border p-3.5 ${style.wrap}`}>
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconBg}`} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.description}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
