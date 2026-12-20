import { AlertCircle, FileUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MAX_RESUME_FILE_BYTES, formatBytes } from '../../constants/resumes'

export function ResumeUploadModal({ prefill = null, onClose, onUploaded }) {
  const [file, setFile] = useState(prefill?.file || null)
  const [title, setTitle] = useState(prefill?.title || '')
  const [versionLabel, setVersionLabel] = useState(prefill?.versionLabel || 'v1')
  const [targetRole, setTargetRole] = useState(prefill?.targetRole || '')
  const [description, setDescription] = useState(prefill?.description || '')
  const [tags, setTags] = useState(prefill?.tags || '')
  const [isDefault, setIsDefault] = useState(Boolean(prefill?.isDefault))
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !uploading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [uploading, onClose])

  const acceptFile = (candidate) => {
    setError('')
    if (!candidate) return
    const name = String(candidate.name || '').toLowerCase()
    if (!name.endsWith('.pdf') && !name.endsWith('.docx')) {
      setError('Only .pdf and .docx files are supported.')
      return
    }
    if (candidate.size === 0) {
      setError('Selected file is empty.')
      return
    }
    if (candidate.size > MAX_RESUME_FILE_BYTES) {
      setError('File exceeds the 2 MB maximum limit.')
      return
    }
    setFile(candidate)
    if (!title.trim()) {
      setTitle(candidate.name.replace(/\.(pdf|docx)$/i, '').slice(0, 140))
    }
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer?.files?.[0]) {
      acceptFile(e.dataTransfer.files[0])
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (uploading) return
    setError('')

    if (!file) {
      setError('Please select a PDF or DOCX resume file.')
      return
    }
    if (!title.trim()) {
      setError('Resume title is required.')
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', title.trim())
    formData.append('versionLabel', versionLabel.trim() || 'v1')
    formData.append('targetRole', targetRole.trim())
    formData.append('description', description.trim())
    formData.append('tags', tags)
    formData.append('isDefault', String(isDefault))

    setUploading(true)
    try {
      await onUploaded(formData)
    } catch (err) {
      setError(err?.message || 'Unable to upload resume.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-upload-title"
    >
      <button
        type="button"
        aria-label="Close upload backdrop"
        onClick={() => !uploading && onClose()}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="resume-upload-title" className="text-base font-semibold text-slate-900">
              {prefill?.isNewVersion ? 'Upload New Resume Version' : 'Upload Resume'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              PDF or DOCX only · max 2 MB · stored securely inside MongoDB (private per account).
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Drag-and-drop & keyboard-accessible picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
              dragging
                ? 'border-indigo-400 bg-indigo-50/70'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <FileUp className="mx-auto h-7 w-7 text-indigo-500" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-slate-800">
              {file ? `${file.name} (${formatBytes(file.size)})` : 'Drag & drop a PDF or DOCX here'}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              onChange={(e) => acceptFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {file ? 'Change File' : 'Browse Files'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="res-title" className="mb-1 block text-xs font-medium text-slate-700">
                Resume Title <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-title"
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Full-Stack Engineer Resume"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="res-ver" className="mb-1 block text-xs font-medium text-slate-700">
                Version Label
              </label>
              <input
                id="res-ver"
                type="text"
                maxLength={40}
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="e.g., v2"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="res-role" className="mb-1 block text-xs font-medium text-slate-700">
                Target Role
              </label>
              <input
                id="res-role"
                type="text"
                maxLength={120}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., Senior Backend Engineer"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="res-tags" className="mb-1 block text-xs font-medium text-slate-700">
                Tags (comma-separated)
              </label>
              <input
                id="res-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="e.g., React, Node, FinTech"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="res-desc" className="mb-1 block text-xs font-medium text-slate-700">
              Description / Notes
            </label>
            <textarea
              id="res-desc"
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional summary of tailored highlights…"
              className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Set as default resume for new applications
          </label>
        </div>

        <footer className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={uploading || !file}
            className="inline-flex min-w-[140px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
          >
            {uploading && (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}
            {uploading ? 'Uploading…' : 'Upload Resume'}
          </button>
        </footer>
      </form>
    </div>
  )
}
