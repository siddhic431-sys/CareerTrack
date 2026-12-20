import { api } from './api.js'

export const remindersApi = {
  list: (params = {}, options = {}) => api.get('/reminders', { ...options, params }),
  summary: (params = {}, options = {}) => api.get('/reminders/summary', { ...options, params }),
  getById: (id, params = {}, options = {}) => api.get(`/reminders/${id}`, { ...options, params }),
  create: (payload, options = {}) => api.post('/reminders', payload, options),
  update: (id, payload, options = {}) => api.patch(`/reminders/${id}`, payload, options),
  lifecycle: (id, payload, options = {}) => api.patch(`/reminders/${id}/complete`, payload, options),
  snooze: (id, payload, options = {}) => api.patch(`/reminders/${id}/snooze`, payload, options),
  remove: (id, options = {}) => api.delete(`/reminders/${id}`, options),
  reconcile: (options = {}) => api.post('/reminders/reconcile', {}, options),
}
