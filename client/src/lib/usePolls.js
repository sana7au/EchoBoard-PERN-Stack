import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { POLL_PAGE_SIZE } from './polls.js'

const EMPTY = { key: null, polls: [], total: 0, hasMore: false, clockOffset: 0, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

/**
 * The polls of one tab: tab is 'open', 'upcoming' or 'closed'.
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  the tab or the signed-in person changed, old cards stay while the new ones load
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * viewer: the signed-in user's id (or ''). The list is public, but a token is sent when there is one, so each
 *         poll can say whether this person already voted. A new viewer reloads the list.
 * enabled: false while the session is still being restored.
 * clockOffset: the server's clock minus this computer's clock, so countdowns are right even if the clock is off.
 */
export function usePolls({ tab, viewer = '', enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const key = `${tab}|${viewer}|${reloadKey}`

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    api(`/polls?status=${tab}&limit=${POLL_PAGE_SIZE}&offset=0`, { silent: true, signal: controller.signal })
      .then((data) => {
        setState({
          key,
          polls: data.polls,
          total: data.total,
          hasMore: data.hasMore,
          clockOffset: Date.parse(data.serverTime) - Date.now(),
          error: ''
        })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key, error: error.message })
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [enabled, key, tab])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.polls.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(`/polls?status=${tab}&limit=${POLL_PAGE_SIZE}&offset=${state.polls.length}`, {
        silent: true,
        signal: controller.signal
      })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.polls.map((poll) => poll.id))

        return {
          ...current,
          polls: [...current.polls, ...data.polls.filter((poll) => !seen.has(poll.id))],
          total: data.total,
          hasMore: data.hasMore
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, tab, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return {
    polls: state.polls,
    total: state.total,
    hasMore: state.hasMore,
    clockOffset: state.clockOffset,
    error: state.error,
    status,
    loadingMore,
    moreError,
    loadMore,
    reload
  }
}