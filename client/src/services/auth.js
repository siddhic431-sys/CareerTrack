import { api } from './api.js'

/**
 * Authentication API helpers built on HttpOnly cookie sessions + CSRF protection.
 * login, register, and logout pass skipRefresh so ordinary 401 responses
 * (e.g., invalid credentials) never trigger token refresh or session expiration.
 */
export const authApi = {
  register: (payload, options = {}) =>
    api.post('/auth/register', payload, {
      ...options,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
  login: (payload, options = {}) =>
    api.post('/auth/login', payload, {
      ...options,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
  logout: (options = {}) =>
    api.post('/auth/logout', undefined, {
      ...options,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
  getMe: (options = {}) => api.get('/auth/me', options),
  updatePreferences: (payload, options = {}) => api.patch('/auth/preferences', payload, options),
}
