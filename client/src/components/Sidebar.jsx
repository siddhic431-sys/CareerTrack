import { useEffect } from 'react'
import {
  BriefcaseIcon,
  CloseIcon,
  DashboardIcon,
  ListIcon,
  LogOutIcon,
  SettingsIcon,
  UserIcon,
} from './Icons'

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: DashboardIcon },
  { id: 'applications', label: 'Applications', icon: ListIcon },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
]

function SidebarContent({ activeView, onNavigate, onCloseMobile, user, onLogout }) {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <BriefcaseIcon className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              CareerTrack
            </span>
            <span className="block text-[11px] font-medium text-slate-500">
              Application Tracker
            </span>
          </div>
        </button>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeView === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`}
              />
              <span>{label}</span>
              {id === 'settings' && (
                <span className="ml-auto rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                  Soon
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-slate-100 p-4">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200/70">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/80">
            <UserIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-800">{user?.name}</p>
            <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <LogOutIcon className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  )
}

export function Sidebar({ activeView, onNavigate, mobileOpen, onCloseMobile, user, onLogout }) {
  useEffect(() => {
    if (!mobileOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onCloseMobile()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen, onCloseMobile])

  const handleSelect = (view) => {
    onNavigate(view)
    onCloseMobile()
  }

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200/80 bg-white lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        <SidebarContent
          activeView={activeView}
          onNavigate={onNavigate}
          user={user}
          onLogout={onLogout}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-64 max-w-[82vw] border-r border-slate-200 bg-white shadow-xl">
            <SidebarContent
              activeView={activeView}
              onNavigate={handleSelect}
              onCloseMobile={onCloseMobile}
              user={user}
              onLogout={onLogout}
            />
          </div>
        </div>
      )}
    </>
  )
}
