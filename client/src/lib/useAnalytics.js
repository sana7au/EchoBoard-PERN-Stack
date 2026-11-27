import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { filtersToQuery } from './analyticsFilters.js'

const EMPTY = { key: null, data: null, error: '' }

/**
 * One analytics endpoint: GET /api/staff/analytics/<endpoint>?<filters>
 * endpoint: 'summary', 'trend', 'by-department' or 'top-issues'. extra: a ready query part such as 'limit=5'.
 *   status 'loading'     first load
 *   status 'refreshing'  the filters changed, the old data stays visible while the new data loads
 *   status 'ready'       done
 *   status 'error'       the request failed
 * reload() asks again. Every result is stamped with the request it was loaded for.
 */
export function useAnalyticsData(endpoint, filters, extra = '') {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  const query = [filtersToQuery(filters), extra].filter(Boolean).join('&')
  const key = `${endpoint}|${query}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api(`/staff/analytics/${endpoint}${query ? `?${query}` : ''}`, { signal: controller.signal })
      .then((data) => setState({ key, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [key, endpoint, query])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.data ? 'refreshing' : 'loading'

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data: state.data, status, error: settled ? state.error : '', reload }
}