import { useEffect, useState } from 'react'
import { api } from './api.js'

// The building list rarely changes, so it is loaded once and reused.
let cache = null

/**
 * status 'loading' | 'ready' | 'error'
 * The post form treats the building as optional, so an error never blocks posting.
 */
export function useBuildings() {
  const [state, setState] = useState(() =>
    cache ? { status: 'ready', buildings: cache } : { status: 'loading', buildings: [] }
  )

  useEffect(() => {
    if (cache) return undefined

    const controller = new AbortController()

    api('/buildings', { auth: false, signal: controller.signal })
      .then((data) => {
        cache = data.buildings
        setState({ status: 'ready', buildings: data.buildings })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ status: 'error', buildings: [] })
      })

    return () => controller.abort()
  }, [])

  return state
}