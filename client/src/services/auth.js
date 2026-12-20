import { api } from './api.js'

/**
 * Authentication, profile, preferences, session management, and account deletion API helpers.
 * Built on HttpOnly cookie sessions + CSRF protection.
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
  getProfile: (options = {}) => api.get('/auth/profile', options),
  updateProfile: (payload, options = {}) => api.patch('/auth/profile', payload, options),
  getPreferences: (options = {}) => api.get('/auth/preferences', options),
  updatePreferences: (payload, options = {}) => api.patch('/auth/preferences', payload, options),
  changePassword: (payload, options = {}) =>
    api.post('/auth/change-password', payload, {
      ...options,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
  getSessions: (options = {}) => api.get('/auth/sessions', options),
  revokeSession: (id, options = {}) => api.delete(`/auth/sessions/${encodeURIComponent(id)}`, options),
  revokeOtherSessions: (options = {}) => api.post('/auth/sessions/revoke-others', {}, options),
  revokeAllSessions: (options = {}) =>
    api.post('/auth/sessions/revoke-all', {}, {
      ...options,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
  getPrivacySummary: (options = {}) => api.get('/auth/privacy-summary', options),
  deleteAccount: (payload, options = {}) =>
    api.delete('/auth/account', {
      ...options,
      body: payload,
      skipRefresh: true,
      skipUnauthorizedRedirect: true,
    }),
}
