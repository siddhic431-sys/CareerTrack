/**
 * Reusable HTTP client for the CareerTrack backend API.
 * Uses VITE_API_URL when explicitly set, otherwise defaults to '/api'
 * so the Vite dev proxy forwards requests to the backend server.
 *
 * Security note: Bearer JWTs are stored strictly in module memory — never in
 * localStorage/sessionStorage and never logged. A full page refresh clears the
 * token and requires signing in again. For production hardening, migrating to
 * HttpOnly, Secure, SameSite cookie-based sessions is recommended.
 */

const rawBaseUrl = import.meta.env?.VITE_API_URL
export const API_BASE_URL = (rawBaseUrl && rawBaseUrl.trim() ? rawBaseUrl.trim() : '/api').replace(
  /\/+$/,
  '',
)

let authToken = null
let unauthorizedHandler = null

export const setAuthToken = (token) => {
  authToken = typeof token === 'string' && token.trim() ? token.trim() : null
}

export const clearAuthToken = () => {
  authToken = null
}

export const getAuthToken = () => authToken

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

const request = async (
  endpoint,
  { method = 'GET', body, params, headers, signal, skipAuth = false } = {},
) => {
  const url = buildUrl(endpoint, params)
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  }

  const usedToken = !skipAuth ? authToken : null
  if (usedToken) {
    requestHeaders.Authorization = `Bearer ${usedToken}`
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

    const apiError = new ApiError(message, {
      status: response.status,
      details,
      data,
    })

    // Only treat 401 as session expiration for authenticated requests that actually carried a token
    // Ignore stale 401s from a previously cleared/replaced token and never fire on login/register
    if (
      response.status === 401 &&
      !skipAuth &&
      usedToken &&
      authToken === usedToken &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(apiError)
    }

    throw apiError
  }

  return data
}

export const api = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
  post: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'POST', body }),
  patch: (endpoint, body, options = {}) => request(endpoint, { ...options, method: 'PATCH', body }),
  delete: (endpoint, options = {}) => request(endpoint, { ...options, method: 'DELETE' }),
}

export const checkHealth = (options = {}) => api.get('/health', { ...options, skipAuth: true })
