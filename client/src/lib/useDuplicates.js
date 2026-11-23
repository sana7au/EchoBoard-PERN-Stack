import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const EMPTY = { key: null, pairs: [], total: 0, minSimilarity: 0, error: '' }

/**
 * The likely duplicate issues for the Staff Console (GET /api/staff/duplicates).
 *   status 'loading'     first load
 *   status 'refreshing'  a reload is running, the old cards stay on screen
 *   status 'ready'       done
 *   status 'error'       the request failed
 */
export function useDuplicates() {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  useEffect(() => {
    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api('/staff/duplicates', { signal: controller.signal })
      .then((data) =>
        setState({ key: reloadKey, pairs: data.pairs, total: data.total, minSimilarity: data.minSimilarity, error: '' })
      )
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key: reloadKey, error: error.message })
      })

    return () => controller.abort()
  }, [reloadKey])

  const settled = state.key === reloadKey
  const status = settled ? (state.error ? 'error' : 'ready') : state.pairs.length > 0 ? 'refreshing' : 'loading'

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { pairs: state.pairs, total: state.total, minSimilarity: state.minSimilarity, error: state.error, status, reload }
}