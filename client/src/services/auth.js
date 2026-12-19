import { api } from './api.js'

/**
 * Authentication API helpers built on top of the shared api.js client.
 * login and register explicitly pass skipAuth so ordinary 401 responses
 * (e.g., invalid credentials) are never treated as session expiration.
 */
export const authApi = {
  register: (payload, options = {}) =>
    api.post('/auth/register', payload, { ...options, skipAuth: true }),
  login: (payload, options = {}) =>
    api.post('/auth/login', payload, { ...options, skipAuth: true }),
  getMe: (options = {}) => api.get('/auth/me', options),
}
