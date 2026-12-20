import { AlertCircle, Download, Eye, GitCompare, History, Sparkles, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { AnalysisResultView } from '../components/analyzer/AnalysisResultView'
import { ExportModal } from '../components/exports/ExportModal'
import { useAuth } from '../hooks/useAuth'
import { analysesApi } from '../services/analyses'
import { applicationsApi } from '../services/applications'
import { resumesApi } from '../services/resumes'
import { formatInterviewDate, getBrowserTimeZone } from '../utils/timezone'

export function AnalyzerPage() {
  const { user } = useAuth()
  const { showToast } = useOutletContext()
  const [searchParams] = useSearchParams()
  const prefillAppId = searchParams.get('applicationId') || ''

  const timeZone = user?.timezone && user.timezone !== 'UTC' ? user.timezone : getBrowserTimeZone()
  const dateFormat = user?.dateFormat || 'MMM d, yyyy'

  const [tab, setTab] = useState('analyze')
  const [resumes, setResumes] = useState([])
  const [apps, setApps] = useState([])
  const [history, setHistory] = useState([])
  const [histTick, setHistTick] = useState(0)

  // Analyze form state
  const [selectedResumeId, setSelectedResumeId] = useState('')
  const [selectedAppId, setSelectedAppId] = useState(prefillAppId)
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [formError, setFormError] = useState('')
  const [currentResult, setCurrentResult] = useState(null)

  // Compare state
  const [compareIds, setCompareIds] = useState([])
  const [compareResult, setCompareResult] = useState(null)
  const [comparing, setComparing] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      resumesApi.list({ limit: 50 }, { signal: controller.signal }),
      applicationsApi.list({ limit: 100, sortBy: 'updatedAt', order: 'desc' }, { signal: controller.signal }),
    ])
      .then(([resRes, appRes]) => {
        const ready = (resRes.data || [])
        setResumes(ready)
        const firstReady = ready.find((r) => r.extractionStatus === 'Ready')
        if (firstReady) setSelectedResumeId((prev) => prev || firstReady._id)
        setApps(appRes.data || [])

        if (prefillAppId) {
          const match = (appRes.data || []).find((a) => a._id === prefillAppId)
          if (match) {
            setJobTitle(match.role || '')
            setCompany(match.company || '')
            if (match.jobDescription) setJobDescription(match.jobDescription)
            const rId = match.resume?._id || match.resume
            if (rId) setSelectedResumeId(String(rId))
          }
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [prefillAppId])

  useEffect(() => {
    const controller = new AbortController()
    analysesApi
      .list({ limit: 30 }, { signal: controller.signal })
      .then((res) => setHistory(res.data || []))
      .catch(() => {})
    return () => controller.abort()
  }, [histTick])

  const reloadHistory = useCallback(() => setHistTick((t) => t + 1), [])

  const handleSelectApp = (appId) => {
    setSelectedAppId(appId)
    const match = apps.find((a) => a._id === appId)
    if (match) {
      setJobTitle(match.role || '')
      setCompany(match.company || '')
      if (match.jobDescription) setJobDescription(match.jobDescription)
    }
  }

  const handleAnalyze = async (e) => {
    e.preventDefault()
    if (analyzing) return
    setFormError('')

    if (!selectedResumeId) {
      setFormError('Select a resume with Ready extracted text.')
      return
    }
    if (!jobDescription.trim()) {
      setFormError('Paste a job description to analyze.')
      return
    }

    setAnalyzing(true)
    try {
      const res = await analysesApi.create({
        resumeId: selectedResumeId,
        applicationId: selectedAppId || null,
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        jobDescription: jobDescription.trim(),
      })
      setCurrentResult(res.data)
      showToast(res.deduplicated ? 'Returned saved analysis for identical inputs.' : 'Resume analysis complete.')
      reloadHistory()
    } catch (err) {
      setFormError(err?.message || 'Unable to analyze resume.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleCompare = async (e) => {
    e.preventDefault()
    if (comparing) return
    setFormError('')
    if (compareIds.length < 2 || compareIds.length > 3) {
      setFormError('Select 2 or 3 Ready resumes to compare.')
      return
    }
    if (!jobDescription.trim()) {
      setFormError('Paste a job description to compare against.')
      return
    }
    setComparing(true)
    try {
      const res = await analysesApi.compare({
        resumeIds: compareIds,
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        jobDescription: jobDescription.trim(),
      })
      setCompareResult(res.data)
    } catch (err) {
      setFormError(err?.message || 'Unable to compare resumes.')
    } finally {
      setComparing(false)
    }
  }

  const handleViewHistoryItem = async (id) => {
    try {
      const res = await analysesApi.getById(id)
      setCurrentResult(res.data)
      setTab('analyze')
    } catch (err) {
      showToast(err?.message || 'Unable to load analysis.', 'error')
    }
  }

  const handleDeleteHistoryItem = async (id) => {
    try {
      await analysesApi.remove(id)
      showToast('Analysis deleted.')
      if (currentResult?._id === id) setCurrentResult(null)
      reloadHistory()
    } catch (err) {
      showToast(err?.message || 'Unable to delete analysis.', 'error')
    }
  }

  const toggleCompareId = (id) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev,
    )
  }

  const readyResumes = resumes.filter((r) => r.extractionStatus === 'Ready')

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Resume &amp; Job Match Analyzer</h2>
          <p className="text-xs text-slate-500">
            Local, privacy-preserving rule-based analysis. Your resume and job description never leave CareerTrack.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {[
            ['analyze', 'Analyze', Sparkles],
            ['compare', 'Compare', GitCompare],
            ['history', `History (${history.length})`, History],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                setFormError('')
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {formError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          {formError}
        </div>
      )}

      {tab === 'analyze' && (
        <div className="space-y-6">
          <form onSubmit={handleAnalyze} className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="an-resume" className="mb-1 block text-xs font-medium text-slate-700">
                  Resume (Ready text required) <span className="text-rose-500">*</span>
                </label>
                <select
                  id="an-resume"
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Select a resume…</option>
                  {resumes.map((r) => (
                    <option key={r._id} value={r._id} disabled={r.extractionStatus !== 'Ready'}>
                      {r.title} ({r.versionLabel}) — {r.extractionStatus}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="an-app" className="mb-1 block text-xs font-medium text-slate-700">
                  Prefill from Application (optional)
                </label>
                <select
                  id="an-app"
                  value={selectedAppId}
                  onChange={(e) => handleSelectApp(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">None (manual entry)</option>
                  {apps.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.company} — {a.role}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="an-title" className="mb-1 block text-xs font-medium text-slate-700">
                  Job Title
                </label>
                <input
                  id="an-title"
                  type="text"
                  maxLength={150}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g., Full-Stack Engineer"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="an-company" className="mb-1 block text-xs font-medium text-slate-700">
                  Company Name
                </label>
                <input
                  id="an-company"
                  type="text"
                  maxLength={150}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="e.g., Acme Corp"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="an-jd" className="text-xs font-medium text-slate-700">
                  Job Description <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">{jobDescription.length}/20000</span>
              </div>
              <textarea
                id="an-jd"
                rows={7}
                maxLength={20000}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the full job description including Required and Preferred qualifications…"
                className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={analyzing || readyResumes.length === 0}
                className="inline-flex min-w-[160px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {analyzing ? 'Analyzing…' : 'Analyze Resume'}
              </button>
            </div>
          </form>

          {currentResult && <AnalysisResultView analysis={currentResult} />}
        </div>
      )}

      {tab === 'compare' && (
        <div className="space-y-6">
          <form onSubmit={handleCompare} className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <p className="text-xs text-slate-600">
              Select 2 or 3 resumes with <strong>Ready</strong> text to compare against the same job description.
            </p>
            <div className="flex flex-wrap gap-2">
              {readyResumes.map((r) => {
                const selected = compareIds.includes(r._id)
                return (
                  <button
                    key={r._id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleCompareId(r._id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      selected
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {r.title} ({r.versionLabel})
                  </button>
                )
              })}
            </div>
            <textarea
              rows={5}
              maxLength={20000}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the shared job description to compare selected resumes…"
              className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={comparing || compareIds.length < 2}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {comparing ? 'Comparing…' : 'Compare Selected Resumes'}
              </button>
            </div>
          </form>

          {compareResult && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {compareResult.comparisons.map((item) => {
                const isHighest = item.resume._id === compareResult.highestEstimatedAlignmentId
                return (
                  <div key={item.resume._id} className={`rounded-2xl border bg-white p-5 shadow-xs ${isHighest ? 'border-emerald-300 ring-1 ring-inset ring-emerald-200' : 'border-slate-200/80'}`}>
                    {isHighest && (
                      <span className="mb-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Highest estimated alignment
                      </span>
                    )}
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.resume.title} ({item.resume.versionLabel})
                    </h3>
                    <p className="mt-2 text-3xl font-bold text-indigo-700 tabular-nums">
                      {item.overallScore !== null ? `${item.overallScore}%` : '—'}
                    </p>
                    <p className="mt-2 text-xs text-slate-600">
                      Matched skills: <strong>{item.matchedSkills?.length || 0}</strong> · Not found:{' '}
                      <strong>{item.missingSkills?.length || 0}</strong>
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          {history.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              No saved analyses yet (max 30 saved per account).
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {history.map((item) => (
                <li key={item._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {item.jobTitle || 'Untitled Role'} {item.company ? `— ${item.company}` : ''}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {item.resume?.title || 'Resume'} ({item.resume?.versionLabel || 'v1'}) ·{' '}
                      {formatInterviewDate(item.createdAt, timeZone, dateFormat)} · {item.engineVersion}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700 tabular-nums">
                      {item.overallScore !== null ? `${item.overallScore}%` : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleViewHistoryItem(item._id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      View
                    </button>
                    <button
                      type="button"
                      aria-label="Delete analysis"
                      onClick={() => handleDeleteHistoryItem(item._id)}
                      className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialDataset="analyses"
        allowDatasetSwitch={false}
        onSuccess={(msg) => showToast?.(msg, 'success')}
      />
    </div>
  )
}
