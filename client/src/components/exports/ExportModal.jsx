import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, Loader2, ShieldAlert, X } from 'lucide-react'
import { EXPORT_DATASET_CATALOG, EXPORT_RANGE_OPTIONS } from '../../constants/exports'
import { reportsApi } from '../../services/reports'

const buildDefaultColumns = (datasetKey) => {
  const def = EXPORT_DATASET_CATALOG[datasetKey]
  if (!def) return []
  return def.columns.filter((c) => c.defaultSelected).map((c) => c.key)
}

export function ExportModal(props) {
  if (!props.isOpen) return null
  const resetKey = `${props.initialDataset || 'applications'}|${props.initialRange || 'all'}|${props.initialStartDate || ''}|${props.initialEndDate || ''}`
  return <ExportModalContent key={resetKey} {...props} />
}

function ExportModalContent({
  onClose,
  initialDataset = 'applications',
  initialFilters = null,
  initialRange = 'all',
  initialStartDate = '',
  initialEndDate = '',
  sortBy = 'createdAt',
  order = 'desc',
  allowDatasetSwitch = true,
  onSuccess,
}) {
  const hasActivePageFilters = Boolean(
    initialFilters && Object.values(initialFilters).some((v) => v !== undefined && v !== null && String(v).trim() !== ''),
  )

  const [dataset, setDataset] = useState(initialDataset)
  const [range, setRange] = useState(initialRange)
  const [startDate, setStartDate] = useState(initialStartDate)
  const [endDate, setEndDate] = useState(initialEndDate)
  const [useFilters, setUseFilters] = useState(hasActivePageFilters)
  const [includeSensitive, setIncludeSensitive] = useState(false)
  const [includeBom, setIncludeBom] = useState(true)
  const [timestampFormat, setTimestampFormat] = useState('iso')
  const [selectedColumns, setSelectedColumns] = useState(() => buildDefaultColumns(initialDataset))

  const [previewState, setPreviewState] = useState({
    key: null,
    count: null,
    exceedsRowLimit: false,
    maxRows: 5000,
    error: '',
  })
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const downloadAbortRef = useRef(null)

  const datasetDef = EXPORT_DATASET_CATALOG[dataset] || EXPORT_DATASET_CATALOG.applications
  const hasSensitiveColumns = datasetDef.columns.some((c) => c.sensitive)

  // Keyboard Escape handler
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !downloading) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [downloading, onClose])

  // Cancel any in-flight download on unmount
  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort()
    }
  }, [])

  const effectiveFilters = useMemo(() => {
    const out = {
      useFilters: datasetDef.supportsFilters && useFilters,
      range: datasetDef.supportsRange ? range : 'all',
    }
    if (datasetDef.supportsRange && range === 'custom') {
      out.startDate = startDate
      out.endDate = endDate
    }
    if (datasetDef.supportsFilters && useFilters && initialFilters) {
      Object.assign(out, initialFilters)
    }
    return out
  }, [datasetDef.supportsFilters, datasetDef.supportsRange, useFilters, range, startDate, endDate, initialFilters])

  const needsCustomDates = datasetDef.supportsRange && range === 'custom' && (!startDate || !endDate)
  const previewKey = `${dataset}|${includeSensitive}|${selectedColumns.join(',')}|${JSON.stringify(effectiveFilters)}`

  // Fetch exact preview count when config changes
  useEffect(() => {
    if (needsCustomDates || selectedColumns.length === 0) return undefined

    const controller = new AbortController()
    const currentKey = previewKey
    const timer = window.setTimeout(() => {
      reportsApi
        .previewExport(
          {
            dataset,
            columns: selectedColumns,
            includeSensitive,
            filters: effectiveFilters,
          },
          { signal: controller.signal },
        )
        .then((res) => {
          setPreviewState({
            key: currentKey,
            count: res?.data?.exactCount ?? 0,
            exceedsRowLimit: Boolean(res?.data?.exceedsRowLimit),
            maxRows: res?.data?.maxRows ?? 5000,
            error: '',
          })
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return
          setPreviewState({
            key: currentKey,
            count: null,
            exceedsRowLimit: false,
            maxRows: 5000,
            error: err?.message || 'Could not calculate record count.',
          })
        })
    }, 180)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [dataset, needsCustomDates, selectedColumns, includeSensitive, effectiveFilters, previewKey])

  const preview = needsCustomDates
    ? { loading: false, count: null, exceedsRowLimit: false, maxRows: 5000, error: '' }
    : selectedColumns.length === 0
      ? { loading: false, count: 0, exceedsRowLimit: false, maxRows: 5000, error: '' }
      : previewState.key !== previewKey
        ? { loading: true, count: previewState.count, exceedsRowLimit: false, maxRows: previewState.maxRows, error: '' }
        : { loading: false, count: previewState.count, exceedsRowLimit: previewState.exceedsRowLimit, maxRows: previewState.maxRows, error: previewState.error }

  const handleDatasetChange = (nextKey) => {
    setDataset(nextKey)
    setIncludeSensitive(false)
    setSelectedColumns(buildDefaultColumns(nextKey))
    setError('')
  }

  const toggleColumn = (key, isSensitive) => {
    if (isSensitive && !includeSensitive) return
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const handleIncludeSensitiveChange = (checked) => {
    setIncludeSensitive(checked)
    if (!checked) {
      const sensitiveKeys = new Set(datasetDef.columns.filter((c) => c.sensitive).map((c) => c.key))
      setSelectedColumns((prev) => prev.filter((k) => !sensitiveKeys.has(k)))
    }
  }

  const handleSelectAll = () => {
    const allowed = datasetDef.columns
      .filter((c) => !c.sensitive || includeSensitive)
      .map((c) => c.key)
    setSelectedColumns(allowed)
  }

  const handleClearSelection = () => {
    setSelectedColumns([])
  }

  const handleDownload = async () => {
    if (downloading) return
    if (selectedColumns.length === 0) {
      setError('Please select at least one column to export.')
      return
    }
    if (datasetDef.supportsRange && range === 'custom' && (!startDate || !endDate)) {
      setError('Select both start and end dates for a custom range.')
      return
    }
    if (preview.exceedsRowLimit) {
      setError(`Export exceeds the ${preview.maxRows.toLocaleString()}-row limit. Narrow your date range or filters.`)
      return
    }

    setDownloading(true)
    setError('')
    const controller = new AbortController()
    downloadAbortRef.current = controller

    try {
      const result = await reportsApi.exportCsv(
        dataset,
        {
          columns: selectedColumns,
          includeSensitive,
          includeBom,
          timestampFormat,
          filters: effectiveFilters,
          sortBy,
          order,
        },
        { signal: controller.signal },
      )
      onSuccess?.(`Downloaded ${result.filename}`)
      onClose()
    } catch (err) {
      if (err?.name === 'AbortError') return
      setError(err?.message || 'Unable to generate CSV export. Please try again.')
    } finally {
      downloadAbortRef.current = null
      setDownloading(false)
    }
  }

  const handleCancel = () => {
    if (downloading && downloadAbortRef.current) {
      downloadAbortRef.current.abort()
      setDownloading(false)
      return
    }
    onClose()
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="export-modal-title" className="text-lg font-semibold text-slate-900">
              Export CSV Report
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{datasetDef.description}</p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close export modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Dataset selector */}
          {allowDatasetSwitch && (
            <div>
              <label htmlFor="export-dataset" className="block text-sm font-medium text-slate-700">
                Dataset
              </label>
              <select
                id="export-dataset"
                value={dataset}
                onChange={(e) => handleDatasetChange(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {Object.values(EXPORT_DATASET_CATALOG).map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Date Range */}
          {datasetDef.supportsRange && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="export-range" className="block text-sm font-medium text-slate-700">
                  Date range (UTC)
                </label>
                <select
                  id="export-range"
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {EXPORT_RANGE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {range === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="export-start" className="block text-xs font-medium text-slate-600">
                      Start date
                    </label>
                    <input
                      id="export-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="export-end" className="block text-xs font-medium text-slate-600">
                      End date
                    </label>
                    <input
                      id="export-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter Scope toggle */}
          {datasetDef.supportsFilters && hasActivePageFilters && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Export scope
              </span>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-5">
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="export-scope"
                    checked={useFilters}
                    onChange={() => setUseFilters(true)}
                    className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Export filtered results (all matching pages)</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="export-scope"
                    checked={!useFilters}
                    onChange={() => setUseFilters(false)}
                    className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Export all records</span>
                </label>
              </div>
            </div>
          )}

          {/* Columns Selection */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700">
                Columns ({selectedColumns.length} selected)
              </span>
              <div className="flex items-center gap-3 text-xs font-medium">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-indigo-600 hover:text-indigo-700"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="text-slate-500 hover:text-slate-700"
                >
                  Clear
                </button>
              </div>
            </div>

            {hasSensitiveColumns && (
              <label className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={includeSensitive}
                  onChange={(e) => handleIncludeSensitiveChange(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                />
                <span>
                  <span className="font-semibold">Include sensitive / optional text fields</span>{' '}
                  (private notes, contact details, meeting URLs, or full job descriptions). Excluded by default.
                </span>
              </label>
            )}

            <div className="mt-2.5 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-2">
              {datasetDef.columns.map((col) => {
                const locked = col.sensitive && !includeSensitive
                const checked = selectedColumns.includes(col.key)
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                      locked ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-700 hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => toggleColumn(col.key, col.sensitive)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                    />
                    <span className="truncate">{col.label}</span>
                    {col.sensitive && (
                      <span className="ml-auto rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        Optional
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
          </div>

          {/* Formatting options */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="export-ts-format" className="block text-sm font-medium text-slate-700">
                Date &amp; timestamp format
              </label>
              <select
                id="export-ts-format"
                value={timestampFormat}
                onChange={(e) => setTimestampFormat(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="iso">ISO 8601 UTC (unambiguous)</option>
                <option value="local">Local timezone display</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={includeBom}
                  onChange={(e) => setIncludeBom(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Include UTF-8 BOM (Excel compatibility)</span>
              </label>
            </div>
          </div>

          {/* Privacy & Limits summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800">
                {preview.loading ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                    Counting matching records…
                  </span>
                ) : preview.error ? (
                  <span className="text-rose-600">{preview.error}</span>
                ) : preview.count !== null ? (
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Exact record count: <strong>{preview.count.toLocaleString()}</strong>
                  </span>
                ) : (
                  'Select dates to calculate exact record count.'
                )}
              </span>
              <span className="text-slate-500">Max {preview.maxRows.toLocaleString()} rows / 10 MB</span>
            </div>
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span>
                Internal account IDs, authentication tokens, binary resumes, and full extracted text are never exported.
                Cells starting with formula characters (<code className="font-mono">= + - @</code> or control characters) are prefixed with{' '}
                <code className="font-mono">&apos;</code> to prevent spreadsheet formula injection.
              </span>
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            {downloading ? 'Cancel download' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={downloading || selectedColumns.length === 0 || preview.exceedsRowLimit}
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-60"
          >
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Preparing CSV…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Download CSV
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
