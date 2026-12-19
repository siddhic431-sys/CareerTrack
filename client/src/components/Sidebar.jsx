import {
  Briefcase,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { CORE_NAV_ITEMS, UPCOMING_NAV_ITEMS } from '../constants/navigation'

export function Sidebar({
  collapsed = false,
  onToggleCollapse,
  onCloseMobile,
  user,
  onLogout,
  isMobile = false,
}) {
  const showLabels = isMobile || !collapsed

  return (
    <div className="flex h-full flex-col bg-white">
      <div
        className={`flex h-16 items-center border-b border-slate-100 ${
          showLabels ? 'justify-between px-4' : 'justify-center px-2'
        }`}
      >
        <NavLink
          to="/dashboard"
          onClick={onCloseMobile}
          title="CareerTrack"
          className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Briefcase className="h-4 w-4" aria-hidden="true" />
          </span>
          {showLabels && (
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight text-slate-900">
                CareerTrack
              </span>
              <span className="block truncate text-[11px] font-medium text-indigo-600">
                2.0 Workspace
              </span>
            </div>
          )}
        </NavLink>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          showLabels && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        )}
      </div>

      {!isMobile && collapsed && (
        <div className="flex justify-center border-b border-slate-100 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {showLabels && (
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Workspace
          </p>
        )}
        <ul className="space-y-1">
          {CORE_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                onClick={onCloseMobile}
                title={collapsed && !isMobile ? label : undefined}
                className={({ isActive }) =>
                  `flex items-center rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    showLabels ? 'gap-3 px-2.5 py-2' : 'justify-center p-2.5'
                  } ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-indigo-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    {showLabels && <span className="truncate">{label}</span>}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="mt-6">
          {showLabels && (
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Coming Soon
            </p>
          )}
          <ul className="space-y-1">
            {UPCOMING_NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <div
                  aria-disabled="true"
                  title={`${label} — Coming soon`}
                  className={`flex cursor-not-allowed items-center rounded-lg text-sm font-medium text-slate-400 select-none ${
                    showLabels ? 'gap-3 px-2.5 py-2' : 'justify-center p-2.5'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                  {showLabels && (
                    <>
                      <span className="truncate">{label}</span>
                      <span className="ml-auto rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-slate-400 uppercase">
                        Soon
                      </span>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <div className="border-t border-slate-100 p-3">
        {showLabels ? (
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-200/70">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/80">
              <User className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-800">{user?.name}</p>
              <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
            </div>
          </div>
        ) : (
          <div
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/80"
            title={user?.name || 'Account'}
          >
            <User className="h-4 w-4" aria-hidden="true" />
          </div>
        )}

        <button
          type="button"
          onClick={onLogout}
          title={collapsed && !isMobile ? 'Sign out' : undefined}
          aria-label="Sign out"
          className={`mt-2 flex w-full items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
            showLabels ? 'gap-2 px-3 py-2' : 'p-2'
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {showLabels && <span>Sign out</span>}
        </button>
      </div>
    </div>
  )
}
