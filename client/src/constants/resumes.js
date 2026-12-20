export const MAX_RESUME_FILE_BYTES = 2 * 1024 * 1024 // 2 MB
export const MAX_RESUMES_PER_USER = 5
export const MAX_TOTAL_RESUME_BYTES = 10 * 1024 * 1024 // 10 MB

export const EXTRACTION_STATUS_STYLES = Object.freeze({
  Ready: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  Pending: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  'No Extractable Text': 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  Failed: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
})

export const formatBytes = (bytes = 0) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const getExtractionBadgeClass = (status) =>
  EXTRACTION_STATUS_STYLES[status] || EXTRACTION_STATUS_STYLES.Pending
