import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

export const USER_PAGE_SIZE = 20

const NO_COUNTS = { guest: 0, student: 0, moderator: 0, admin: 0 }
const EMPTY = { key: null, users: [], total: 0, hasMore: false, counts: NO_COUNTS, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

function pathFor({ q, role }, offset) {
  const params = new URLSearchParams({ limit: String(USER_PAGE_SIZE), offset: String(offset) })

  if (q) params.set('q', q)
  if (role) params.set('role', role)

  return `/staff/users?${params.toString()}`
}

/**
 * The accounts for the Users and roles page (GET /api/staff/users).
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  the search or the role filter changed, old cards stay while the new ones load
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * counts: the real totals per role for the filter chips. reload() asks again (after a role change).
 */
export function useStaffUsers({ q, role }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const key = `${q}|${role}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api(pathFor({ q, role }, 0), { signal: controller.signal })
      .then((data) => {
        setState({ key, users: data.users, total: data.total, hasMore: data.hasMore, counts: data.counts, error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState((current) => ({ ...EMPTY, key, counts: current.counts, error: error.message }))
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [key, q, role])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.users.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(pathFor({ q, role }, state.users.length), { signal: controller.signal })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.users.map((user) => user.id))

        return {
          ...current,
          users: [...current.users, ...data.users.filter((user) => !seen.has(user.id))],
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
  }, [key, q, role, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return {
    users: state.users,
    total: state.total,
    hasMore: state.hasMore,
    counts: state.counts,
    error: settled ? state.error : '',
    status,
    loadingMore,
    moreError,
    loadMore,
    reload
  }
}