import { api } from './api.js'

export const interviewsApi = {
  list: (params = {}, options = {}) => api.get('/interviews', { ...options, params }),
  getById: (id, options = {}) => api.get(`/interviews/${id}`, options),
  create: (payload, options = {}) => api.post('/interviews', payload, options),
  update: (id, payload, options = {}) => api.patch(`/interviews/${id}`, payload, options),
  remove: (id, options = {}) => api.delete(`/interviews/${id}`, options),
}
