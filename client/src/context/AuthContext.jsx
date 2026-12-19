import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from '../services/api'
import { authApi } from '../services/auth'
import { AuthContext } from './authContextInstance'

/**
 * Centralized authentication state provider using in-memory Bearer JWT storage.
 * No tokens or passwords are ever written to localStorage or sessionStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(getAuthToken()))
  const [sessionMessage, setSessionMessage] = useState('')

  const handleSessionExpired = useCallback((error) => {
    clearAuthToken()
    setUser(null)
    setSessionMessage(
      error?.message === 'Token has expired'
        ? 'Your session has expired. Please sign in again.'
        : 'Your session is no longer valid. Please sign in again.',
    )
  }, [])

  // Register global 401 handler for authenticated requests only
  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired)
    return () => setUnauthorizedHandler(null)
  }, [handleSessionExpired])

  // If an in-memory token exists on mount, validate it with GET /api/auth/me
  useEffect(() => {
    const token = getAuthToken()
    if (!token) return undefined

    const controller = new AbortController()
    authApi
      .getMe({ signal: controller.signal })
      .then((res) => {
        setUser(res.data?.user || null)
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return
        clearAuthToken()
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
    const { token, user: authenticatedUser } = res.data
    setAuthToken(token)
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
    const { token, user: registeredUser } = res.data
    setAuthToken(token)
    setUser(registeredUser)
    setSessionMessage('')
    return registeredUser
  }, [])

  const logout = useCallback(() => {
    clearAuthToken()
    setUser(null)
    setSessionMessage('')
  }, [])

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('')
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
    }),
    [user, loading, sessionMessage, login, register, logout, clearSessionMessage],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
