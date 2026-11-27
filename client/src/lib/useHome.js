import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const REFRESH_MS = 60000
const EMPTY = { key: null, data: null, error: '' }

/**
 * The campus overview of the Home page (GET /api/home/overview).
 *   status 'loading'  first load (skeletons)
 *   status 'ready'    there is data. A background refresh that fails keeps showing the old numbers.
 *   status 'error'    the first load failed (nothing to show yet)
 * The page refreshes itself once a minute while the tab is visible. reload() asks again.
 * The overview is the same for everyone, so no token is sent.
 */
export function useHomeOverview() {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  const key = String(reloadKey)

  useEffect(() => {
    const controller = new AbortController()

    api('/home/overview', { auth: false, silent: true, signal: controller.signal })
      .then((data) => setState({ key, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState((current) => ({ key, data: current.data, error: error.message }))
      })

    return () => controller.abort()
  }, [key])

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setReloadKey((current) => current + 1)
    }, REFRESH_MS)

    return () => clearInterval(timer)
  }, [])

  const settled = state.key === key
  const status = state.data ? 'ready' : settled ? 'error' : 'loading'

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data: state.data, status, error: state.error, reload }
}