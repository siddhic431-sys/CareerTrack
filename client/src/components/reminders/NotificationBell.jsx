import { Bell, CheckCheck, Clock } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { notificationsApi } from '../../services/notifications'
import {
  formatInterviewDate,
  formatInterviewTime,
  getBrowserTimeZone,
} from '../../utils/timezone'

const POLL_INTERVAL_MS = 120000 // 2 minutes while tab is visible

export function NotificationBell({ refreshSignal = 0 }) {
  const { user } = useAuth()
  const timeZone =
    user?.timezone && user.timezone !== 'UTC' ? user.timezone : getBrowserTimeZone()
  const timeFormat = user?.timeFormat || '12h'
  const dateFormat = user?.dateFormat || 'MMM d, yyyy'
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const containerRef = useRef(null)

  const syncAndFetch = useCallback(async ({ signal } = {}) => {
    try {
      await notificationsApi.reconcile({ signal })
      const res = await notificationsApi.list({ limit: 15 }, { signal })
      if (!signal?.aborted) {
        setItems(res.data?.items || [])
        setUnreadCount(res.data?.unreadCount || 0)
      }
    } catch {
      // Silently ignore transient polling or abort errors without disturbing UI
    }
  }, [])

  // Initial sync + visibility-aware polling (pauses when tab is hidden)
  useEffect(() => {
    const controller = new AbortController()
    let active = true

    const run = async () => {
      try {
        await notificationsApi.reconcile({ signal: controller.signal })
        const res = await notificationsApi.list({ limit: 15 }, { signal: controller.signal })
        if (active && !controller.signal.aborted) {
          setItems(res.data?.items || [])
          setUnreadCount(res.data?.unreadCount || 0)
        }
      } catch {
        // Silently ignore transient polling or abort errors
      }
    }

    const kick = setTimeout(() => {
      void run()
    }, 0)

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void run()
      }
    }, POLL_INTERVAL_MS)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void run()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      active = false
      clearTimeout(kick)
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refreshSignal])

  useEffect(() => {
    if (!open) return undefined
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const handleToggle = async () => {
    const nextOpen = !open
    setOpen(nextOpen)
    if (nextOpen) {
      setLoading(true)
      await syncAndFetch()
      setLoading(false)
    }
  }

  const handleMarkRead = async (id) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await notificationsApi.markRead(id)
      setItems((prev) =>
        prev.map((n) => (n._id === id ? { ...n, read: true, readAt: new Date().toISOString() } : n)),
      )
      setUnreadCount(res.data?.unreadCount ?? 0)
    } catch {
      // ignore
    } finally {
      setBusy(false)
    }
  }

  const handleMarkAllRead = async () => {
    if (busy || unreadCount === 0) return
    setBusy(true)
    try {
      await notificationsApi.markAllRead()
      setItems((prev) => prev.map((n) => ({ ...n, read: true })))
      setUnreadCount(0)
    } catch {
      // ignore
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Notifications</h2>
              <p className="text-[10px] text-slate-400">In-app only · updates while open</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loading ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
                <p className="mt-2 text-xs font-medium text-slate-600">No notifications yet</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Due and overdue reminders appear here when you visit CareerTrack.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((item) => (
                  <li
                    key={item._id}
                    className={`px-4 py-3 transition-colors ${
                      item.read ? 'bg-white' : 'bg-indigo-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs ${item.read ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>
                          {item.title}
                        </p>
                        {item.message && (
                          <p className="mt-0.5 text-[11px] text-slate-500">{item.message}</p>
                        )}
                        <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400 tabular-nums">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatInterviewDate(item.occurredAt, timeZone, dateFormat)} ·{' '}
                          {formatInterviewTime(item.occurredAt, timeZone, timeFormat)}
                        </p>
                      </div>
                      {!item.read && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarkRead(item._id)}
                          className="shrink-0 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-50"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-center">
            <Link
              to="/reminders"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View All Reminders
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
