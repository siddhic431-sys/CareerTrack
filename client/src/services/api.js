/**
 * Reusable HTTP client for the CareerTrack backend API.
 * Uses VITE_API_URL when explicitly set, otherwise defaults to '/api'
 * so the Vite dev proxy forwards requests to the backend server.
 */

const rawBaseUrl = import.meta.env?.VITE_API_URL
export const API_BASE_URL = (rawBaseUrl && rawBaseUrl.trim() ? rawBaseUrl.trim() : '/api').replace(
  /\/+$/,
  '',
)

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

const request = async (endpoint, { method = 'GET', body, params, headers, signal } = {}) => {
  const url = buildUrl(endpoint, params)
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  }

  const fetchOptions = {
    method,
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

    throw new ApiError(message, {
      status: response.status,
      details,
      data,
    })
  }

  return data
}

export const api = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
  post: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'POST', body }),
  patch: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'PATCH', body }),
  delete: (endpoint, options = {}) => request(endpoint, { ...options, method: 'DELETE' }),
}

export const checkHealth = (options = {}) => api.get('/health', options)
