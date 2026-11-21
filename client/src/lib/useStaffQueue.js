import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

export const QUEUE_PAGE_SIZE = 10

const EMPTY = { key: null, tab: null, items: [], total: 0, hasMore: false, counts: { held: 0, reported: 0 }, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

/**
 * The items of one moderation tab: tab is 'held', 'reported' or 'history'.
 *   status 'loading'     first load of this tab (skeleton cards)
 *   status 'refreshing'  a reload is running, the old cards stay on screen
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * counts: { held, reported } for the tab badges (always the real totals from the server)
 * removeItem(id) takes one card off the screen, adjustCount(name, delta) moves a badge number.
 * enabled: false for a tab that has no data (the Duplicates tab).
 */
export function useStaffQueue({ tab, enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const key = `${tab}|${reloadKey}`

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    api(`/staff/queue?tab=${tab}&limit=${QUEUE_PAGE_SIZE}&offset=0`, { signal: controller.signal })
      .then((data) => {
        setState({
          key,
          tab,
          items: data.items,
          total: data.total,
          hasMore: data.hasMore,
          counts: data.counts,
          error: ''
        })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState((current) => ({ ...EMPTY, key, tab, counts: current.counts, error: error.message }))
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [enabled, key, tab])

  // Items of another tab are never shown under this one
  const items = state.tab === tab ? state.items : []
  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : items.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(`/staff/queue?tab=${tab}&limit=${QUEUE_PAGE_SIZE}&offset=${state.items.length}`, {
        signal: controller.signal
      })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.items.map((item) => item.id))

        return {
          ...current,
          items: [...current.items, ...data.items.filter((item) => !seen.has(item.id))],
          total: data.total,
          hasMore: data.hasMore,
          counts: data.counts
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, tab, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  const removeItem = useCallback((id) => {
    setState((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== id),
      total: Math.max(0, current.total - 1)
    }))
  }, [])

  const adjustCount = useCallback((name, delta) => {
    setState((current) => {
      if (typeof current.counts[name] !== 'number') return current
      return { ...current, counts: { ...current.counts, [name]: Math.max(0, current.counts[name] + delta) } }
    })
  }, [])

  return {
    items,
    total: state.tab === tab ? state.total : 0,
    hasMore: state.tab === tab ? state.hasMore : false,
    counts: state.counts,
    error: settled ? state.error : '',
    status,
    loadingMore,
    moreError,
    loadMore,
    reload,
    removeItem,
    adjustCount
  }
}