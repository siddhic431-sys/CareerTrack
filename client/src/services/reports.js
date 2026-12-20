import { api } from './api'

export const reportsApi = {
  getSummary: (params = {}, options = {}) => api.get('/reports/summary', { ...options, params }),
  previewExport: (payload, options = {}) => api.post('/exports/preview', payload, options),
  exportCsv: (dataset, payload, options = {}) =>
    api.download(`/exports/${dataset}`, payload, {
      ...options,
      fallbackFilename: `careertrack-${dataset}.csv`,
    }),
  exportPersonalData: ({ currentPassword, includeJobDescriptions = false }, options = {}) =>
    api.download(
      '/exports/personal-data',
      { currentPassword, includeJobDescriptions },
      {
        ...options,
        skipRefresh: true, // Wrong password returns 401 and must NOT trigger session logout
        fallbackFilename: 'careertrack-personal-data.json',
      },
    ),
}
