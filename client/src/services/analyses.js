import { api } from './api.js'

export const analysesApi = {
  create: (payload, options = {}) => api.post('/analyses', payload, options),
  compare: (payload, options = {}) => api.post('/analyses/compare', payload, options),
  list: (params = {}, options = {}) => api.get('/analyses', { ...options, params }),
  summary: (options = {}) => api.get('/analyses/summary', options),
  getById: (id, options = {}) => api.get(`/analyses/${id}`, options),
  remove: (id, options = {}) => api.delete(`/analyses/${id}`, options),
}
