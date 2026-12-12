import { filtersToQuery } from './analyticsFilters.js'
import { API_BASE, ApiError, tokenStore } from './api.js'

const FALLBACK_NAME = 'echoboard-feedback.csv'

function fileNameOf(response) {
  const header = response.headers.get('Content-Disposition') || ''
  const match = /filename="?([^";]+)"?/i.exec(header)

  return match ? match[1] : FALLBACK_NAME
}

function numberOf(response, name) {
  const value = Number(response.headers.get(name))

  return Number.isFinite(value) ? value : 0
}

/**
 * Downloads GET /api/staff/export.csv for the given analytics filters and saves it as a file.
 * Returns { filename, rows, hidden, minGroupSize, truncated, limit } so the page can say what happened.
 * Throws an ApiError (the same shape as api.js) when the server refuses.
 */
export async function downloadCsv(filters, format = 'csv') {
  const query = filtersToQuery(filters)
  const token = tokenStore.get()

  let response

  try {
      response = await fetch(`${API_BASE}/api/staff/export.${format === 'pdf' ? 'pdf' : 'csv'}${query ? `?${query}` : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check that it is running.')
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const info = data && data.error ? data.error : {}
    const { code = 'ERROR', message = 'Something went wrong.', ...details } = info

    // Token expired mid-use: the gate modal reopens on the login step
    if (response.status === 401 && token && (code === 'TOKEN_EXPIRED' || code === 'INVALID_TOKEN')) {
      window.dispatchEvent(new CustomEvent('echoboard:session-expired'))
    }

    throw new ApiError(response.status, code, message, details)
  }

  const blob = await response.blob()
  const filename = fileNameOf(response)

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)

  return {
    filename,
    rows: numberOf(response, 'X-Export-Rows'),
    hidden: numberOf(response, 'X-Export-Hidden'),
    minGroupSize: numberOf(response, 'X-Export-Min-Group'),
    truncated: response.headers.get('X-Export-Truncated') === 'true',
    limit: numberOf(response, 'X-Export-Limit')
  }
}