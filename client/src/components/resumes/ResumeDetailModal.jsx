import { Download, RefreshCw, Star, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatBytes, getExtractionBadgeClass } from '../../constants/resumes'
import { resumesApi } from '../../services/resumes'
import { StatusBadge } from '../StatusBadge'

export function ResumeDetailModal({
  resumeId,
  onClose,
  onUpdated,
  onDeleteRequest,
  onViewApplication,
}) {
  const [tab, setTab] = useState('overview')
  const [resume, setResume] = useState(null)
  const [linkedApps, setLinkedApps] = useState([])
  const [extracted, setExtracted] = useState(null)
  const [pdfUrl, setPdfUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Editable metadata
  const [editTitle, setEditTitle] = useState('')
  const [editRole, setEditRole] = useState('')
  const [editVersion, setEditVersion] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editDesc, setEditDesc] = useState('')

  useEffect(() => {
    if (!resumeId) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      resumesApi.getById(resumeId, { signal: controller.signal }),
      resumesApi.getApplications(resumeId, { signal: controller.signal }),
      resumesApi.getText(resumeId, { signal: controller.signal }),
    ])
      .then(([detailRes, appsRes, textRes]) => {
        if (!active) return
        const doc = detailRes.data
        setResume(doc)
        setEditTitle(doc.title || '')
        setEditRole(doc.targetRole || '')
        setEditVersion(doc.versionLabel || 'v1')
        setEditTags((doc.tags || []).join(', '))
        setEditDesc(doc.description || '')
        setLinkedApps(appsRes.data || [])
        setExtracted(textRes.data || null)
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && active) {
          setError(err?.message || 'Unable to load resume details.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [resumeId])

  // Revoke temporary object URL cleanly whenever preview URL changes or modal closes
  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl)
    }
  }, [pdfUrl])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const handleDownload = async () => {
    if (!resume) return
    const blob = await resumesApi.fetchBlob(resume._id)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = resume.originalFileName || `${resume.title}.${resume.fileType}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleLoadPdfPreview = async () => {
    if (!resume || resume.fileType !== 'pdf' || pdfUrl) return
    setBusy(true)
    try {
      const blob = await resumesApi.fetchBlob(resume._id, { inline: true })
      setPdfUrl(URL.createObjectURL(blob))
    } catch (err) {
      setError(err?.message || 'Unable to load PDF preview.')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveMeta = async (e) => {
    e.preventDefault()
    if (!resume || busy) return
    setBusy(true)
    setError('')
    try {
      const res = await resumesApi.update(resume._id, {
        title: editTitle.trim(),
        targetRole: editRole.trim(),
        versionLabel: editVersion.trim() || 'v1',
        tags: editTags,
        description: editDesc.trim(),
        expectedVersion: resume.version ?? 0,
      })
      setResume((prev) => ({ ...prev, ...res.data }))
      onUpdated?.()
    } catch (err) {
      setError(err?.message || 'Unable to update resume.')
    } finally {
      setBusy(false)
    }
  }

  const handleRetryExtraction = async () => {
    if (!resume || busy) return
    setBusy(true)
    try {
      const res = await resumesApi.retryExtraction(resume._id)
      const textRes = await resumesApi.getText(resume._id)
      setResume((prev) => ({ ...prev, ...res.data }))
      setExtracted(textRes.data)
      onUpdated?.()
    } catch (err) {
      setError(err?.message || 'Unable to retry extraction.')
    } finally {
      setBusy(false)
    }
  }

  const handleSetDefault = async () => {
    if (!resume || busy) return
    setBusy(true)
    try {
      const res = await resumesApi.setDefault(resume._id)
      setResume((prev) => ({ ...prev, ...res.data }))
      onUpdated?.()
    } catch (err) {
      setError(err?.message || 'Unable to set default resume.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-detail-title"
    >
      <button
        type="button"
        aria-label="Close details backdrop"
        onClick={() => !busy && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="resume-detail-title" className="truncate text-lg font-semibold text-slate-900">
                {resume?.title || 'Resume Details'}
              </h2>
              {resume?.isDefault && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  <Star className="h-3 w-3" aria-hidden="true" />
                  Default
                </span>
              )}
            </div>
            {resume && (
              <p className="mt-0.5 text-xs text-slate-500">
                {resume.originalFileName} · {resume.fileType.toUpperCase()} · {formatBytes(resume.fileSize)} · {resume.versionLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close resume details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Sub-tabs */}
        <div className="flex gap-1 border-b border-slate-100 px-6 pt-2">
          {[
            ['overview', 'Overview & Edit'],
            ['preview', 'Text / File Preview'],
            ['applications', `Linked Apps (${linkedApps.length})`],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                if (id === 'preview' && resume?.fileType === 'pdf') void handleLoadPdfPreview()
              }}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                tab === id
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : !resume ? null : tab === 'overview' ? (
            <div className="space-y-5">
              {/* Real current linked-application outcome insights */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  Current Linked-Application Outcomes
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Snapshot of applications currently linked to this version (does not imply causation).
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-inset ring-slate-200/60">
                    <p className="text-lg font-semibold text-slate-900 tabular-nums">{resume.insights?.linkedApplications || 0}</p>
                    <p className="text-[11px] text-slate-500">Linked</p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-inset ring-slate-200/60">
                    <p className="text-lg font-semibold text-violet-700 tabular-nums">{resume.insights?.interviewCount || 0}</p>
                    <p className="text-[11px] text-slate-500">Interviews</p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-inset ring-slate-200/60">
                    <p className="text-lg font-semibold text-emerald-700 tabular-nums">{resume.insights?.offerCount || 0}</p>
                    <p className="text-[11px] text-slate-500">Offers</p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveMeta} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="ed-res-title" className="mb-1 block text-xs font-medium text-slate-700">Title</label>
                    <input
                      id="ed-res-title"
                      type="text"
                      maxLength={140}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ed-res-ver" className="mb-1 block text-xs font-medium text-slate-700">Version</label>
                    <input
                      id="ed-res-ver"
                      type="text"
                      maxLength={40}
                      value={editVersion}
                      onChange={(e) => setEditVersion(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ed-res-role" className="mb-1 block text-xs font-medium text-slate-700">Target Role</label>
                    <input
                      id="ed-res-role"
                      type="text"
                      maxLength={120}
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ed-res-tags" className="mb-1 block text-xs font-medium text-slate-700">Tags</label>
                    <input
                      id="ed-res-tags"
                      type="text"
                      value={editTags}
                      onChange={(e) => setEditTags(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ed-res-desc" className="mb-1 block text-xs font-medium text-slate-700">Description</label>
                  <textarea
                    id="ed-res-desc"
                    rows={2}
                    maxLength={1000}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full resize-y rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getExtractionBadgeClass(resume.extractionStatus)}`}>
                    Text extraction: {resume.extractionStatus}
                  </span>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Save Metadata
                  </button>
                </div>
              </form>
            </div>
          ) : tab === 'preview' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getExtractionBadgeClass(extracted?.extractionStatus || resume.extractionStatus)}`}>
                  {extracted?.extractionStatus || resume.extractionStatus}
                  {extracted?.extractionErrorCode ? ` (${extracted.extractionErrorCode})` : ''}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRetryExtraction}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry Extraction
                </button>
              </div>

              {resume.fileType === 'pdf' && pdfUrl && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <iframe
                    src={pdfUrl}
                    title={`Preview of ${resume.title}`}
                    className="h-80 w-full bg-slate-50"
                  />
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Extracted Plain Text (Untrusted Content Escaped)
                </h3>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">
                  {extracted?.text || 'No extractable text available for this file (scanned/image-only PDF or extraction failed). The original file remains downloadable.'}
                </pre>
              </div>
            </div>
          ) : (
            <div>
              {linkedApps.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                  No applications are linked to this resume version yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                  {linkedApps.map((app) => (
                    <li key={app._id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <button
                        type="button"
                        onClick={() => onViewApplication?.(app)}
                        className="min-w-0 text-left hover:underline"
                      >
                        <p className="truncate font-semibold text-indigo-700">{app.company}</p>
                        <p className="truncate text-slate-500">{app.role}</p>
                      </button>
                      <StatusBadge status={app.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="flex items-center gap-2">
            {resume && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onDeleteRequest(resume)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
            {resume && !resume.isDefault && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSetDefault}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                Set Default
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {resume && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
