import {
  AlertCircle,
  CopyPlus,
  Download,
  Eye,
  FileText,
  FileUp,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { ExportModal } from '../components/exports/ExportModal'
import { ResumeDetailModal } from '../components/resumes/ResumeDetailModal'
import { ResumeUploadModal } from '../components/resumes/ResumeUploadModal'
import {
  MAX_RESUMES_PER_USER,
  MAX_TOTAL_RESUME_BYTES,
  formatBytes,
  getExtractionBadgeClass,
} from '../constants/resumes'
import { useAuth } from '../hooks/useAuth'
import { resumesApi } from '../services/resumes'
import { formatInterviewDate, getBrowserTimeZone } from '../utils/timezone'

export function ResumesPage() {
  const { user } = useAuth()
  const { openDetailModal, showToast, triggerRefresh } = useOutletContext()
  const timeZone = user?.timezone && user.timezone !== 'UTC' ? user.timezone : getBrowserTimeZone()
  const dateFormat = user?.dateFormat || 'MMM d, yyyy'

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [fileType, setFileType] = useState('')
  const [extractionStatus, setExtractionStatus] = useState('')
  const [sortBy, setSortBy] = useState('uploadedAt')
  const [order, setOrder] = useState('desc')
  const [tick, setTick] = useState(0)

  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadPrefill, setUploadPrefill] = useState(null)
  const [detailId, setDetailId] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 250)
    return () => clearTimeout(t)
  }, [searchInput])

  const queryKey = `${tick}|${search}|${fileType}|${extractionStatus}|${sortBy}|${order}`
  const [listState, setListState] = useState({ key: null, items: [], error: '' })
  const [summaryState, setSummaryState] = useState({ key: null, data: null })

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = queryKey
    resumesApi
      .list(
        {
          search: search || undefined,
          fileType: fileType || undefined,
          extractionStatus: extractionStatus || undefined,
          sortBy,
          order,
          limit: 50,
        },
        { signal: controller.signal },
      )
      .then((res) => setListState({ key: currentKey, items: res.data || [], error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setListState({ key: currentKey, items: [], error: err?.message || 'Unable to load resumes.' })
        }
      })
    return () => controller.abort()
  }, [queryKey, search, fileType, extractionStatus, sortBy, order])

  useEffect(() => {
    const controller = new AbortController()
    const currentKey = String(tick)
    resumesApi
      .summary({ signal: controller.signal })
      .then((res) => setSummaryState({ key: currentKey, data: res.data }))
      .catch(() => {})
    return () => controller.abort()
  }, [tick])

  const reload = useCallback(() => {
    setTick((t) => t + 1)
    triggerRefresh?.()
  }, [triggerRefresh])

  const loading = listState.key !== queryKey
  const items = listState.items
  const error = loading ? '' : listState.error
  const summary = summaryState.data || {
    totalResumes: 0,
    linkedApplications: 0,
    defaultResume: null,
    storageUsedBytes: 0,
    limits: { maxResumes: MAX_RESUMES_PER_USER, maxTotalBytes: MAX_TOTAL_RESUME_BYTES },
  }

  const handleUploaded = async (formData) => {
    await resumesApi.upload(formData)
    showToast('Resume uploaded successfully.')
    setUploadOpen(false)
    setUploadPrefill(null)
    reload()
  }

  const handleQuickDownload = async (resume) => {
    try {
      const blob = await resumesApi.fetchBlob(resume._id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = resume.originalFileName || `${resume.title}.${resume.fileType}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      showToast(err?.message || 'Unable to download resume.', 'error')
    }
  }

  const handleSetDefault = async (resume) => {
    try {
      await resumesApi.setDefault(resume._id)
      showToast(`"${resume.title}" set as default resume.`)
      reload()
    } catch (err) {
      showToast(err?.message || 'Unable to update default resume.', 'error')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await resumesApi.remove(deleteTarget._id)
      showToast('Resume deleted. Linked applications were preserved.')
      setDeleteTarget(null)
      setDetailId(null)
      reload()
    } catch (err) {
      showToast(err?.message || 'Unable to delete resume.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const quotaFull = summary.totalResumes >= (summary.limits?.maxResumes || MAX_RESUMES_PER_USER)

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Resume Library</h2>
          <p className="text-xs text-slate-500">
            Store tailored PDF &amp; DOCX versions privately inside MongoDB (up to 5 files, 2 MB each, 10 MB total).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={quotaFull}
            onClick={() => {
              setUploadPrefill(null)
              setUploadOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Upload Resume
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total Resumes</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalResumes} <span className="text-sm font-normal text-slate-400">/ {summary.limits?.maxResumes || 5}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Linked Applications</p>
          <p className="mt-1.5 text-2xl font-semibold text-indigo-700 tabular-nums">{summary.linkedApplications}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Default Resume</p>
          <p className="mt-1.5 truncate text-sm font-semibold text-slate-900">
            {summary.defaultResume ? `${summary.defaultResume.title} (${summary.defaultResume.versionLabel})` : 'None set'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Storage Used</p>
          <p className="mt-1.5 text-lg font-semibold text-slate-900 tabular-nums">
            {formatBytes(summary.storageUsedBytes)}{' '}
            <span className="text-xs font-normal text-slate-400">/ 10 MB</span>
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title, target role, or tag…"
            className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by file type"
          value={fileType}
          onChange={(e) => setFileType(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="">All formats</option>
          <option value="pdf">PDF</option>
          <option value="docx">DOCX</option>
        </select>
        <select
          aria-label="Filter by extraction status"
          value={extractionStatus}
          onChange={(e) => setExtractionStatus(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="">All text states</option>
          <option value="Ready">Ready</option>
          <option value="No Extractable Text">No Extractable Text</option>
          <option value="Failed">Failed</option>
        </select>
        <select
          aria-label="Sort resumes"
          value={`${sortBy}:${order}`}
          onChange={(e) => {
            const [s, o] = e.target.value.split(':')
            setSortBy(s)
            setOrder(o)
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="uploadedAt:desc">Newest uploaded</option>
          <option value="title:asc">Title (A–Z)</option>
          <option value="fileSize:desc">Largest size</option>
          <option value="linkedCount:desc">Most linked apps</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-white" />)}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-rose-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-rose-900">{error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-3 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <FileText className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">No resumes uploaded yet</h3>
          <p className="mt-1 text-xs text-slate-500">
            Upload your PDF or DOCX resume to link exact versions to job applications.
          </p>
          <button
            type="button"
            onClick={() => {
              setUploadPrefill(null)
              setUploadOpen(true)
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            Upload Your First Resume
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((r) => (
            <article key={r._id} className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-semibold text-slate-900">{r.title}</h3>
                      {r.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                          <Star className="h-2.5 w-2.5" aria-hidden="true" />
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {r.targetRole || 'General role'} · {r.versionLabel} · {r.fileType.toUpperCase()} · {formatBytes(r.fileSize)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${getExtractionBadgeClass(r.extractionStatus)}`}>
                    {r.extractionStatus}
                  </span>
                </div>

                {r.tags?.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {r.tags.map((tag) => (
                      <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-[11px] text-slate-500 tabular-nums">
                  Uploaded {formatInterviewDate(r.uploadedAt, timeZone, dateFormat)} · Linked to{' '}
                  <strong className="font-semibold text-slate-800">{r.linkedCount || 0}</strong>{' '}
                  {r.linkedCount === 1 ? 'application' : 'applications'}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setDetailId(r._id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickDownload(r)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download
                </button>
                <button
                  type="button"
                  disabled={quotaFull}
                  onClick={() => {
                    setUploadPrefill({
                      isNewVersion: true,
                      title: r.title,
                      targetRole: r.targetRole,
                      tags: (r.tags || []).join(', '),
                      description: r.description,
                      versionLabel: 'v2',
                    })
                    setUploadOpen(true)
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Version
                </button>
                {!r.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(r)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${r.title}`}
                  onClick={() => setDeleteTarget(r)}
                  className="ml-auto rounded-lg border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {uploadOpen && (
        <ResumeUploadModal
          prefill={uploadPrefill}
          onClose={() => {
            setUploadOpen(false)
            setUploadPrefill(null)
          }}
          onUploaded={handleUploaded}
        />
      )}

      {detailId && (
        <ResumeDetailModal
          resumeId={detailId}
          onClose={() => setDetailId(null)}
          onUpdated={reload}
          onDeleteRequest={(r) => setDeleteTarget(r)}
          onViewApplication={(app) => {
            setDetailId(null)
            openDetailModal(app)
          }}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <button
            type="button"
            aria-label="Cancel deletion"
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Delete Resume?</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Delete <strong className="font-semibold text-slate-900">{deleteTarget.title}</strong>?
              {deleteTarget.linkedCount > 0
                ? ` This will unlink ${deleteTarget.linkedCount} linked ${deleteTarget.linkedCount === 1 ? 'application' : 'applications'} without deleting them.`
                : ' No applications are currently linked to this resume.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : deleteTarget.linkedCount > 0 ? 'Unlink & Delete' : 'Delete Resume'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="resumes"
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
