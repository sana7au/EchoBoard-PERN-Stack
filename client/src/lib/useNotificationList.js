import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

export const NOTIFICATION_PAGE_SIZE = 20

const EMPTY = { key: null, items: [], total: 0, hasMore: false, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

function pathFor(unreadOnly, offset) {
  return `/notifications?limit=${NOTIFICATION_PAGE_SIZE}&offset=${offset}${unreadOnly ? '&unread=1' : ''}`
}

/**
 * The notifications of the signed-in person.
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  the filter changed or a reload runs, the old cards stay on screen
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * onUnreadCount(number) is called with the real unread total every time the first page loads, so the bell agrees.
 * patchItem(id, changes) changes one card on screen, markAllRead() marks every card on screen as read.
 * enabled: false until the person is allowed to see this page.
 */
export function useNotificationList({ unreadOnly = false, enabled = true, onUnreadCount }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)
  const countRef = useRef(onUnreadCount)

  useEffect(() => {
    countRef.current = onUnreadCount
  })

  const key = `${unreadOnly ? 'unread' : 'all'}|${reloadKey}`

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api(pathFor(unreadOnly, 0), { signal: controller.signal })
      .then((data) => {
        setState({ key, items: data.notifications, total: data.total, hasMore: data.hasMore, error: '' })
        if (countRef.current) countRef.current(data.unreadCount)
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key, error: error.message })
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [enabled, key, unreadOnly])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.items.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(pathFor(unreadOnly, state.items.length), { signal: controller.signal })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.items.map((item) => item.id))

        return {
          ...current,
          items: [...current.items, ...data.notifications.filter((item) => !seen.has(item.id))],
          total: data.total,
          hasMore: data.hasMore
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, unreadOnly, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  const patchItem = useCallback((id, changes) => {
    setState((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === id ? { ...item, ...changes } : item))
    }))
  }, [])

  const markAllRead = useCallback(() => {
    setState((current) => ({ ...current, items: current.items.map((item) => ({ ...item, isRead: true })) }))
  }, [])

  return {
    items: state.items,
    total: state.total,
    hasMore: state.hasMore,
    error: state.error,
    status,
    loadingMore,
    moreError,
    loadMore,
    reload,
    patchItem,
    markAllRead
  }
}