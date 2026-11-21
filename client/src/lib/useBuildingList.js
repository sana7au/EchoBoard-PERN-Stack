import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

/**
 * The buildings with their coordinates and feedback numbers, loaded fresh each time the page opens.
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  a reload is running, the old cards stay on screen
 *   status 'ready'       done
 *   status 'error'       the load failed
 */
export function useBuildingList() {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ key: null, buildings: [], error: '' })

  useEffect(() => {
    const controller = new AbortController()

    // A public page: a stale token must not open the login window
    api('/buildings', { auth: false, silent: true, signal: controller.signal })
      .then((data) => setState({ key: reloadKey, buildings: data.buildings, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key: reloadKey, buildings: [], error: error.message })
      })

    return () => controller.abort()
  }, [reloadKey])

  const settled = state.key === reloadKey
  const status = settled ? (state.error ? 'error' : 'ready') : state.buildings.length > 0 ? 'refreshing' : 'loading'

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { buildings: state.buildings, error: settled ? state.error : '', status, reload }
}