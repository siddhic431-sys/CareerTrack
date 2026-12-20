import { API_BASE_URL, api } from './api.js'

export const resumesApi = {
  list: (params = {}, options = {}) => api.get('/resumes', { ...options, params }),
  summary: (options = {}) => api.get('/resumes/summary', options),
  getById: (id, options = {}) => api.get(`/resumes/${id}`, options),
  getText: (id, options = {}) => api.get(`/resumes/${id}/text`, options),
  getApplications: (id, options = {}) => api.get(`/resumes/${id}/applications`, options),
  upload: (formData, options = {}) => api.post('/resumes', formData, options),
  update: (id, payload, options = {}) => api.patch(`/resumes/${id}`, payload, options),
  setDefault: (id, options = {}) => api.patch(`/resumes/${id}/default`, {}, options),
  retryExtraction: (id, options = {}) => api.post(`/resumes/${id}/retry-extraction`, {}, options),
  remove: (id, options = {}) => api.delete(`/resumes/${id}`, options),
  fetchBlob: async (id, { inline = false } = {}) => {
    const query = inline ? '?inline=true' : ''
    const res = await fetch(`${API_BASE_URL}/resumes/${id}/download${query}`, {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) {
      throw new Error(`Unable to fetch resume file (status ${res.status}).`)
    }
    return res.blob()
  },
}
