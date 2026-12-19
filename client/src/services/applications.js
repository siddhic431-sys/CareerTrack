import { api } from './api.js'

/**
 * Domain API helpers built on top of the shared api.js client.
 * Preserves exact backend response envelopes ({ success, message?, data, pagination? }).
 */
export const applicationsApi = {
  list: (params = {}, options = {}) => api.get('/applications', { ...options, params }),
  getStats: (options = {}) => api.get('/applications/stats', options),
  getAnalytics: (params = {}, options = {}) =>
    api.get('/applications/analytics', { ...options, params }),
  getBoard: (params = {}, options = {}) =>
    api.get('/applications/board', { ...options, params }),
  getById: (id, options = {}) => api.get(`/applications/${id}`, options),
  getHistory: (id, options = {}) => api.get(`/applications/${id}/history`, options),
  create: (payload, options = {}) => api.post('/applications', payload, options),
  update: (id, payload, options = {}) => api.patch(`/applications/${id}`, payload, options),
  updateStatus: (id, payload, options = {}) =>
    api.patch(`/applications/${id}/status`, payload, options),
  remove: (id, options = {}) => api.delete(`/applications/${id}`, options),
}
