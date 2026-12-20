/**
 * Reusable HTTP client for the CareerTrack backend API.
 * Uses HttpOnly cookies (credentials: 'include') for authentication —
 * NO auth tokens are ever read by JavaScript or stored in localStorage/sessionStorage.
 *
 * State-changing requests automatically fetch and attach a double-submit X-CSRF-Token header.
 * Concurrent 401 responses share a single-flight POST /api/auth/refresh call to avoid
 * refresh token rotation races and replay triggers.
 */

const rawBaseUrl = import.meta.env?.VITE_API_URL
export const API_BASE_URL = (rawBaseUrl && rawBaseUrl.trim() ? rawBaseUrl.trim() : '/api').replace(
  /\/+$/,
  '',
)

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

let csrfToken = null
let csrfPromise = null
let refreshPromise = null
let unauthorizedHandler = null

export const clearCsrfToken = () => {
  csrfToken = null
  csrfPromise = null
}

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null
}

export class ApiError extends Error {
  constructor(message, { status = 0, details = null, data = null, isNetworkError = false } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.data = data
    this.isNetworkError = isNetworkError
  }
}

const buildUrl = (endpoint, params) => {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  const baseWithPath = `${API_BASE_URL}${normalizedPath}`

  if (!params || typeof params !== 'object') {
    return baseWithPath
  }

  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value))
    }
  }

  const queryString = searchParams.toString()
  return queryString ? `${baseWithPath}?${queryString}` : baseWithPath
}

const parseResponseBody = async (response) => {
  if (response.status === 204) return null

  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return response.json()
  }

  const text = await response.text()
  return text || null
}

/**
 * Fetches and caches the CSRF token from GET /api/auth/csrf (single-flight).
 */
export const ensureCsrfToken = async (forceRefresh = false) => {
  if (!forceRefresh && csrfToken) return csrfToken
  if (!forceRefresh && csrfPromise) return csrfPromise

  csrfPromise = (async () => {
    const response = await fetch(buildUrl('/auth/csrf'), {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })

    if (!response.ok) {
      throw new ApiError('Unable to initialize security token.', { status: response.status })
    }

    const data = await parseResponseBody(response)
    const token = data?.data?.csrfToken
    if (typeof token !== 'string' || !token) {
      throw new ApiError('Security token response was invalid.', { status: response.status })
    }

    csrfToken = token
    return token
  })()

  try {
    return await csrfPromise
  } finally {
    csrfPromise = null
  }
}

/**
 * Single-flight session refresh so concurrent 401 responses trigger only one rotation.
 */
const refreshSession = async () => {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    const token = await ensureCsrfToken()
    const response = await fetch(buildUrl('/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-CSRF-Token': token,
      },
    })

    if (!response.ok) {
      const data = await parseResponseBody(response).catch(() => null)
      throw new ApiError(
        (data && typeof data === 'object' && data.message) ||
          'Your session has expired. Please sign in again.',
        { status: response.status, data },
      )
    }

    return parseResponseBody(response)
  })()

  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

const request = async (
  endpoint,
  {
    method = 'GET',
    body,
    params,
    headers,
    signal,
    skipRefresh = false,
    skipUnauthorizedRedirect = false,
    _retried = false,
    _csrfRetried = false,
  } = {},
) => {
  const url = buildUrl(endpoint, params)
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  }

  if (MUTATING_METHODS.has(method)) {
    const token = await ensureCsrfToken()
    requestHeaders['X-CSRF-Token'] = token
  }

  const fetchOptions = {
    method,
    credentials: 'include',
    headers: requestHeaders,
    signal,
  }

  if (body !== undefined) {
    if (body instanceof FormData) {
      fetchOptions.body = body
    } else {
      requestHeaders['Content-Type'] = 'application/json'
      fetchOptions.body = JSON.stringify(body)
    }
  }

  let response
  try {
    response = await fetch(url, fetchOptions)
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error
    }
    throw new ApiError(
      'Unable to reach the server. Please check that the backend is running and try again.',
      { status: 0, isNetworkError: true },
    )
  }

  let data = null
  try {
    data = await parseResponseBody(response)
  } catch {
    throw new ApiError('Received an unreadable response from the server.', {
      status: response.status,
    })
  }

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && data.message) ||
      `Request failed with status ${response.status}`
    const details = data && typeof data === 'object' ? data.details || null : null

    // Retry once with a fresh CSRF token if the cookie rotated out of sync
    if (
      response.status === 403 &&
      MUTATING_METHODS.has(method) &&
      !_csrfRetried &&
      /csrf/i.test(message)
    ) {
      await ensureCsrfToken(true)
      return request(endpoint, {
        method,
        body,
        params,
        headers,
        signal,
        skipRefresh,
        skipUnauthorizedRedirect,
        _retried,
        _csrfRetried: true,
      })
    }

    // Attempt single-flight refresh once on protected 401 responses
    if (response.status === 401 && !skipRefresh && !_retried) {
      try {
        await refreshSession()
        return request(endpoint, {
          method,
          body,
          params,
          headers,
          signal,
          skipRefresh,
          skipUnauthorizedRedirect,
          _retried: true,
          _csrfRetried,
        })
      } catch (refreshError) {
        if (!skipUnauthorizedRedirect && unauthorizedHandler) {
          unauthorizedHandler(refreshError)
        }
        throw refreshError
      }
    }

    const apiError = new ApiError(message, {
      status: response.status,
      details,
      data,
    })

    if (
      response.status === 401 &&
      !skipRefresh &&
      !skipUnauthorizedRedirect &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(apiError)
    }

    throw apiError
  }

  return data
}

const sanitizeClientFilename = (raw, fallback = 'careertrack-export.csv') => {
  if (!raw || typeof raw !== 'string') return fallback
  const stripped = Array.from(raw)
    .map((ch) => {
      const code = ch.charCodeAt(0)
      if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return '-'
      return '/\\:*?"<>|'.includes(ch) ? '-' : ch
    })
    .join('')
  const cleaned = stripped
    .replace(/\.\./g, '-')
    .replace(/^-+|-+$/g, '')
    .trim()
  return cleaned || fallback
}

const extractFilename = (header, fallback) => {
  if (!header) return sanitizeClientFilename(fallback, fallback)
  const utf8Match = header.match(/filename\*=UTF-8''([^;\r\n]+)/i)
  if (utf8Match?.[1]) {
    try {
      return sanitizeClientFilename(decodeURIComponent(utf8Match[1]), fallback)
    } catch {
      // fall through
    }
  }
  const asciiMatch = header.match(/filename="?([^";\r\n]+)"?/i)
  if (asciiMatch?.[1]) {
    return sanitizeClientFilename(asciiMatch[1], fallback)
  }
  return sanitizeClientFilename(fallback, fallback)
}

const downloadFile = async (
  endpoint,
  body,
  {
    method = 'POST',
    fallbackFilename = 'careertrack-export.csv',
    signal,
    skipRefresh = false,
    _retried = false,
    _csrfRetried = false,
  } = {},
) => {
  const url = buildUrl(endpoint)
  const requestHeaders = {
    Accept: 'text/csv, application/json, */*',
  }

  if (MUTATING_METHODS.has(method)) {
    const token = await ensureCsrfToken()
    requestHeaders['X-CSRF-Token'] = token
  }

  const fetchOptions = {
    method,
    credentials: 'include',
    headers: requestHeaders,
    signal,
  }

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json'
    fetchOptions.body = JSON.stringify(body)
  }

  let response
  try {
    response = await fetch(url, fetchOptions)
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(
      'Unable to reach the server. Please check your connection and try again.',
      { status: 0, isNetworkError: true },
    )
  }

  if (!response.ok) {
    const data = await parseResponseBody(response).catch(() => null)
    const message =
      (data && typeof data === 'object' && data.message) ||
      `Export failed with status ${response.status}`

    if (
      response.status === 403 &&
      MUTATING_METHODS.has(method) &&
      !_csrfRetried &&
      /csrf/i.test(message)
    ) {
      await ensureCsrfToken(true)
      return downloadFile(endpoint, body, {
        method,
        fallbackFilename,
        signal,
        skipRefresh,
        _retried,
        _csrfRetried: true,
      })
    }

    if (response.status === 401 && !skipRefresh && !_retried) {
      try {
        await refreshSession()
        return downloadFile(endpoint, body, {
          method,
          fallbackFilename,
          signal,
          skipRefresh,
          _retried: true,
          _csrfRetried,
        })
      } catch (refreshError) {
        if (unauthorizedHandler) unauthorizedHandler(refreshError)
        throw refreshError
      }
    }

    throw new ApiError(message, {
      status: response.status,
      details: data && typeof data === 'object' ? data.details || null : null,
      data,
    })
  }

  const blob = await response.blob()
  const filename = extractFilename(response.headers.get('content-disposition'), fallbackFilename)
  const objectUrl = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = filename
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
  } finally {
    // Revoke promptly so exported private data is not retained in browser memory
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  return { filename, sizeBytes: blob.size }
}

export const api = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
  post: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'POST', body }),
  patch: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'PATCH', body }),
  delete: (endpoint, options = {}) => request(endpoint, { ...options, method: 'DELETE' }),
  download: (endpoint, body, options = {}) => downloadFile(endpoint, body, options),
}

export const checkHealth = (options = {}) => api.get('/health', { ...options, skipRefresh: true })
