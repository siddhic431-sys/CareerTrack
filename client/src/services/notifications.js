import { api } from './api.js'

export const notificationsApi = {
  list: (params = {}, options = {}) => api.get('/notifications', { ...options, params }),
  reconcile: (options = {}) => api.post('/notifications/reconcile', {}, options),
  markRead: (id, options = {}) => api.patch(`/notifications/${id}/read`, {}, options),
  markAllRead: (options = {}) => api.patch('/notifications/read-all', {}, options),
}
