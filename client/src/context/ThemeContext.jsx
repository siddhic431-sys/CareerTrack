import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { APPEARANCE_MODES, APPEARANCE_STORAGE_KEY, ThemeContext } from './themeContextInstance'

const isValidMode = (value) => APPEARANCE_MODES.includes(value)

const readStoredMode = () => {
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY)
    return isValidMode(raw) ? raw : 'system'
  } catch {
    return 'system'
  }
}

const writeStoredMode = (mode) => {
  try {
    if (isValidMode(mode)) {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, mode)
    }
  } catch {
    // Gracefully ignore unavailable or restricted storage
  }
}

const getSystemPrefersDark = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches

const applyResolvedTheme = (resolved) => {
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.setAttribute('data-theme', resolved)
  root.style.colorScheme = resolved
}

/**
 * Centralized appearance provider supporting "light", "dark", and "system".
 *
 * Precedence rules (deterministic & leak-free across accounts):
 *  - When signed in: adopts `user.appearance` on login / account switch.
 *  - When logged out: uses non-sensitive browser preference (`ct-appearance`).
 *  - Never stores tokens or private user records in localStorage.
 */
export function ThemeProvider({ children }) {
  const { user, isAuthenticated, updatePreferences } = useAuth()
  const [mode, setModeState] = useState(() => readStoredMode())
  const [systemDark, setSystemDark] = useState(() => getSystemPrefersDark())
  const [syncError, setSyncError] = useState('')
  const syncedUserIdRef = useRef(null)

  const resolvedTheme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode

  // Apply resolved theme class & data-theme attribute whenever it changes
  useEffect(() => {
    applyResolvedTheme(resolvedTheme)
  }, [resolvedTheme])

  // Subscribe to OS prefers-color-scheme changes
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event) => setSystemDark(Boolean(event.matches))
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    mq.addListener(onChange)
    return () => mq.removeListener(onChange)
  }, [])

  // Synchronize appearance across browser tabs
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== APPEARANCE_STORAGE_KEY) return
      const next = isValidMode(event.newValue) ? event.newValue : 'system'
      setModeState(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Sync account preference once per authenticated user session (prevents cross-account leakage)
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      syncedUserIdRef.current = null
      return
    }
    if (syncedUserIdRef.current === user.id) return
    syncedUserIdRef.current = user.id

    const acctMode = isValidMode(user.appearance) ? user.appearance : 'system'
    writeStoredMode(acctMode)
    // Schedule state sync via microtask to avoid synchronous setState-in-effect warnings
    queueMicrotask(() => setModeState(acctMode))
  }, [isAuthenticated, user?.id, user?.appearance])

  const setMode = useCallback(
    async (nextMode) => {
      if (!isValidMode(nextMode)) return { ok: false, error: 'Invalid appearance mode.' }
      const previous = mode
      setSyncError('')
      setModeState(nextMode)
      writeStoredMode(nextMode)

      if (!isAuthenticated) {
        return { ok: true }
      }

      try {
        await updatePreferences({ appearance: nextMode })
        return { ok: true }
      } catch (err) {
        const message = err?.message || 'Unable to save appearance preference.'
        setSyncError(message)
        // Revert cleanly so UI & server stay consistent on failed save
        setModeState(previous)
        writeStoredMode(previous)
        return { ok: false, error: message }
      }
    },
    [mode, isAuthenticated, updatePreferences],
  )

  const value = useMemo(
    () => ({
      mode,
      resolvedTheme,
      isDark: resolvedTheme === 'dark',
      setMode,
      syncError,
      clearSyncError: () => setSyncError(''),
    }),
    [mode, resolvedTheme, setMode, syncError],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
