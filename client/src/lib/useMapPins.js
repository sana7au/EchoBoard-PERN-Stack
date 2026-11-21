import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

const DEBOUNCE_MS = 300

/**
 * The buildings inside the visible area of the map (GET /api/map/pins).
 *   status 'idle'      nothing asked yet
 *   status 'loading'   a request is running (the previous pins stay visible)
 *   status 'ready'     done
 *   status 'error'     the last request failed (the previous pins stay visible)
 * requestBounds({ south, west, north, east }) asks for a new area after a short pause.
 * retry() asks again for the last area.
 * truncated is true when more buildings were inside the area than the server cap allows.
 */
export function useMapPins() {
  const [state, setState] = useState({ pins: [], truncated: false, limit: 500, status: 'idle', error: '' })
  const timer = useRef(null)
  const controller = useRef(null)
  const lastBounds = useRef(null)

  const load = useCallback((bounds) => {
    // A newer request replaces the one that is still running
    if (controller.current) controller.current.abort()

    const next = new AbortController()
    controller.current = next

    setState((current) => ({ ...current, status: 'loading', error: '' }))

    const query = new URLSearchParams({
      south: String(bounds.south),
      west: String(bounds.west),
      north: String(bounds.north),
      east: String(bounds.east)
    })

    // A public request: a stale token must not open the login window
    api(`/map/pins?${query.toString()}`, { auth: false, silent: true, signal: next.signal })
      .then((data) => {
        setState({ pins: data.pins, truncated: data.truncated, limit: data.limit, status: 'ready', error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState((current) => ({ ...current, status: 'error', error: error.message }))
      })
  }, [])

  const requestBounds = useCallback(
    (bounds) => {
      lastBounds.current = bounds
      clearTimeout(timer.current)
      timer.current = setTimeout(() => load(bounds), DEBOUNCE_MS)
    },
    [load]
  )

  const retry = useCallback(() => {
    if (lastBounds.current) load(lastBounds.current)
  }, [load])

  // Leaving the page stops the timer and any running request
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      if (controller.current) controller.current.abort()
    },
    []
  )

  return { ...state, requestBounds, retry }
}