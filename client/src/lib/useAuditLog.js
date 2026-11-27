import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { auditFiltersToQuery } from './audit.js'

export const AUDIT_PAGE_SIZE = 20

const EMPTY = { key: null, entries: [], total: 0, hasMore: false, actions: [], error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

function pathFor(query, offset) {
  const params = new URLSearchParams(query)

  params.set('limit', String(AUDIT_PAGE_SIZE))
  params.set('offset', String(offset))

  return `/staff/audit?${params.toString()}`
}

/**
 * The audit log (GET /api/staff/audit). filters: { entity, action, q, from, to }.
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  the filters changed, old rows stay while the new ones load
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * actions: every action found in the log, for the filter list (kept while a reload runs).
 */
export function useAuditLog(filters) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const query = auditFiltersToQuery(filters)
  const key = `${query}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api(pathFor(query, 0), { signal: controller.signal })
      .then((data) => {
        setState({
          key,
          entries: data.entries,
          total: data.total,
          hasMore: data.hasMore,
          actions: data.actions,
          error: ''
        })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState((current) => ({ ...EMPTY, key, actions: current.actions, error: error.message }))
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [key, query])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.entries.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(pathFor(query, state.entries.length), { signal: controller.signal })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.entries.map((entry) => entry.id))

        return {
          ...current,
          entries: [...current.entries, ...data.entries.filter((entry) => !seen.has(entry.id))],
          total: data.total,
          hasMore: data.hasMore,
          actions: data.actions
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, query, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return {
    entries: state.entries,
    total: state.total,
    hasMore: state.hasMore,
    actions: state.actions,
    error: settled ? state.error : '',
    status,
    loadingMore,
    moreError,
    loadMore,
    reload
  }
}