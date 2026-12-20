import { AlertCircle, CheckCircle2, Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../../hooks/useTheme'

const CARDS = [
  {
    id: 'light',
    title: 'Light',
    desc: 'Bright surfaces with crisp contrast for daylight workspaces.',
    icon: Sun,
    preview: (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2">
        <div className="mb-1.5 flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-indigo-500" />
          <span className="h-1.5 w-10 rounded bg-slate-300" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <div className="h-6 rounded border border-slate-200 bg-white" />
          <div className="h-6 rounded border border-slate-200 bg-white" />
          <div className="h-6 rounded border border-indigo-200 bg-indigo-50" />
        </div>
      </div>
    ),
  },
  {
    id: 'dark',
    title: 'Dark',
    desc: 'Low-glare slate surfaces tuned for dim lighting and long sessions.',
    icon: Moon,
    preview: (
      <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-950 p-2">
        <div className="mb-1.5 flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-indigo-400" />
          <span className="h-1.5 w-10 rounded bg-slate-600" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <div className="h-6 rounded border border-slate-700 bg-slate-900" />
          <div className="h-6 rounded border border-slate-700 bg-slate-900" />
          <div className="h-6 rounded border border-indigo-500/40 bg-indigo-500/20" />
        </div>
      </div>
    ),
  },
  {
    id: 'system',
    title: 'System',
    desc: 'Automatically matches your operating system appearance preference.',
    icon: Monitor,
    preview: (
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
        <div className="bg-slate-50 p-2">
          <div className="mb-1 h-1.5 w-6 rounded bg-slate-300" />
          <div className="h-5 rounded border border-slate-200 bg-white" />
        </div>
        <div className="bg-slate-950 p-2">
          <div className="mb-1 h-1.5 w-6 rounded bg-slate-600" />
          <div className="h-5 rounded border border-slate-700 bg-slate-900" />
        </div>
      </div>
    ),
  },
]

export function AppearanceSection() {
  const { mode, resolvedTheme, setMode, syncError } = useTheme()

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Appearance</h2>
        <p className="mt-1 text-xs text-slate-500">
          Choose how CareerTrack looks. Changes apply immediately and sync with your account across devices.
          Currently displaying <strong className="font-medium text-slate-700">{resolvedTheme}</strong> mode.
        </p>
      </div>

      {syncError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{syncError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" role="radiogroup" aria-label="Appearance mode">
        {CARDS.map(({ id, title, desc, icon: Icon, preview }) => {
          const selected = mode === id
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setMode(id)}
              className={`flex flex-col rounded-xl border p-3.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                selected
                  ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500/30'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              {preview}
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Icon className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  {title}
                </span>
                {selected && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{desc}</p>
            </button>
          )
        })}
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        Only your non-sensitive theme selection (<code className="font-mono">light</code>,{' '}
        <code className="font-mono">dark</code>, or <code className="font-mono">system</code>) is cached in
        browser storage so pages load without a color flash. Printable reports always use light colors for readability.
      </p>
    </section>
  )
}
