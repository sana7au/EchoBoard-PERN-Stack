import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { filtersToQuery } from './mapFilters.js'

/**
 * The summary of one building for the map panel, narrowed by the filters (GET /api/buildings/:id/summary).
 *   status 'idle'        no building selected
 *   status 'loading'     first load of this building
 *   status 'refreshing'  the filters changed, the old numbers stay visible while the new ones load
 *   status 'ready'       done
 *   status 'error'       the request failed
 * Every result is stamped with the building and filters it was loaded for, so a late answer for an old
 * building can never show up under a new one.
 */
export function useBuildingSummary({ buildingId, filters }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ key: null, buildingId: null, data: null, error: '' })

  const queryString = filtersToQuery(filters)
  const key = `${buildingId}|${queryString}|${reloadKey}`

  useEffect(() => {
    if (!buildingId) return undefined

    const controller = new AbortController()

    // A public request: a stale token must not open the login window
    api(`/buildings/${buildingId}/summary${queryString ? `?${queryString}` : ''}`, {
      auth: false,
      silent: true,
      signal: controller.signal
    })
      .then((data) => setState({ key, buildingId, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, buildingId, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [buildingId, queryString, key])

  const settled = state.key === key
  const data = state.buildingId === buildingId ? state.data : null

  let status = 'idle'

  if (buildingId) {
    if (settled) status = state.error ? 'error' : 'ready'
    else status = data ? 'refreshing' : 'loading'
  }

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data, status, error: settled ? state.error : '', reload }
}