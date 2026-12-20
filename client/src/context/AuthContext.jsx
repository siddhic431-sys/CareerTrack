import { useCallback, useEffect, useMemo, useState } from 'react'
import { clearCsrfToken, setUnauthorizedHandler } from '../services/api'
import { authApi } from '../services/auth'
import { AuthContext } from './authContextInstance'

/**
 * Centralized authentication state provider backed by HttpOnly cookie sessions
 * with automatic silent refresh and CSRF protection.
 * No tokens or passwords are ever stored in JavaScript state, localStorage, or sessionStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sessionMessage, setSessionMessage] = useState('')

  const handleSessionExpired = useCallback((error) => {
    setUser(null)
    setSessionMessage(
      error?.message && /expired|revoked|session/i.test(error.message)
        ? error.message
        : 'Your session has expired. Please sign in again.',
    )
  }, [])

  // Register global 401 handler for expired/revoked protected sessions
  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired)
    return () => setUnauthorizedHandler(null)
  }, [handleSessionExpired])

  // Restore session on initial load / page refresh (auto-refreshes via HttpOnly cookie if needed)
  useEffect(() => {
    const controller = new AbortController()

    authApi
      .getMe({ signal: controller.signal, skipUnauthorizedRedirect: true })
      .then((res) => {
        setUser(res.data?.user || null)
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setUser(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [])

  const login = useCallback(async ({ email, password }) => {
    const res = await authApi.login({
      email: email.trim().toLowerCase(),
      password,
    })
    const authenticatedUser = res.data?.user
    setUser(authenticatedUser)
    setSessionMessage('')
    return authenticatedUser
  }, [])

  const register = useCallback(async ({ name, email, password }) => {
    const res = await authApi.register({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
    })
    const registeredUser = res.data?.user
    setUser(registeredUser)
    setSessionMessage('')
    return registeredUser
  }, [])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      // Even if network logout fails, clear client view state cleanly
    } finally {
      clearCsrfToken()
      setUser(null)
      setSessionMessage('')
    }
  }, [])

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('')
  }, [])

  const updateWeeklyGoal = useCallback(async (weeklyGoal) => {
    const res = await authApi.updatePreferences({ weeklyGoal })
    const updatedUser = res.data?.user
    if (updatedUser) setUser(updatedUser)
    return updatedUser
  }, [])

  const updateProfile = useCallback(async (payload) => {
    const res = await authApi.updateProfile(payload)
    const updatedUser = res.data?.user
    if (updatedUser) setUser(updatedUser)
    return updatedUser
  }, [])

  const updatePreferences = useCallback(async (payload) => {
    const res = await authApi.updatePreferences(payload)
    const updatedUser = res.data?.user
    if (updatedUser) setUser(updatedUser)
    return updatedUser
  }, [])

  const clearLocalAuth = useCallback((message = '') => {
    clearCsrfToken()
    setUser(null)
    setSessionMessage(message)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      loading,
      sessionMessage,
      login,
      register,
      logout,
      clearSessionMessage,
      clearLocalAuth,
      updateWeeklyGoal,
      updateProfile,
      updatePreferences,
    }),
    [
      user,
      loading,
      sessionMessage,
      login,
      register,
      logout,
      clearSessionMessage,
      clearLocalAuth,
      updateWeeklyGoal,
      updateProfile,
      updatePreferences,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
