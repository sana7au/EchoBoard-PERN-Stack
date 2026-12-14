// Small fetch wrapper. All calls go to /api (Vite proxies it to the Express server).
// Errors always arrive in the plan's shape: { error: { code, message } }

const TOKEN_KEY = 'echoboard_token'

export const API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token)
    } catch {
      // storage blocked: the session just will not survive a reload
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
      // nothing to clear
    }
  }
}

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

/**
 * options:
 *   method  GET, POST ...
 *   body    object, sent as JSON
 *   auth    send the saved token (default true)
 *   silent  do not fire the "session expired" event on a 401
 *   signal  AbortSignal
 */
export async function api(path, { method = 'GET', body, auth = true, silent = false, signal } = {}) {
  const headers = {}

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  const token = auth ? tokenStore.get() : null
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  let response

  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check that it is running.')
  }

  let data = null

  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const info = data && data.error ? data.error : {}
    const { code = 'ERROR', message = 'Something went wrong.', ...details } = info

    // Token expired mid-use: the gate modal reopens on the login step
    if (
      response.status === 401 &&
      token &&
      !silent &&
      (code === 'TOKEN_EXPIRED' || code === 'INVALID_TOKEN')
    ) {
      window.dispatchEvent(new CustomEvent('echoboard:session-expired'))
    }

    throw new ApiError(response.status, code, message, details)
  }

  if (data === null) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from server. Check VITE_API_URL.')
  }

  return data
}