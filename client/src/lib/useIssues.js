import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { ISSUE_PAGE_SIZE } from './issues.js'

const EMPTY = { key: null, issues: [], total: 0, hasMore: false, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

function pathFor({ status, sort, category }, offset) {
  const params = new URLSearchParams({
    status,
    sort,
    limit: String(ISSUE_PAGE_SIZE),
    offset: String(offset)
  })

  if (category) params.set('category', category)

  return `/issues?${params.toString()}`
}

/**
 * The issues of one tab (GET /api/issues).
 *   status 'loading'     first load (skeleton cards)
 *   status 'refreshing'  the tab, the filter or the signed-in person changed, old cards stay while the new ones load
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * viewer: the signed-in user's id (or ''). The list is public, but a token is sent when there is one, so each issue
 *         can say whether this person already said me too. A new viewer reloads the list.
 * enabled: false while the session is still being restored.
 * patchIssue(id, changes) updates one card on screen (used for the optimistic me too).
 * Every result is stamped with the key of the request it was loaded for, so a late answer for an old tab can
 * never show up under a new one.
 */
export function useIssues({ status, sort, category = '', viewer = '', enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const key = `${status}|${sort}|${category}|${viewer}|${reloadKey}`

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    // silent: a stale token on this public page must not open the login window
    api(pathFor({ status, sort, category }, 0), { silent: true, signal: controller.signal })
      .then((data) => {
        setState({ key, issues: data.issues, total: data.total, hasMore: data.hasMore, error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key, error: error.message })
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [enabled, key, status, sort, category])

  const settled = state.key === key
  const loadStatus = settled ? (state.error ? 'error' : 'ready') : state.issues.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || loadStatus !== 'ready' || !state.hasMore) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(pathFor({ status, sort, category }, state.issues.length), {
        silent: true,
        signal: controller.signal
      })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.issues.map((issue) => issue.id))

        return {
          ...current,
          issues: [...current.issues, ...data.issues.filter((issue) => !seen.has(issue.id))],
          total: data.total,
          hasMore: data.hasMore
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, status, sort, category, state, loadStatus, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  const patchIssue = useCallback((id, changes) => {
    setState((current) => ({
      ...current,
      issues: current.issues.map((issue) => (issue.id === id ? { ...issue, ...changes } : issue))
    }))
  }, [])

  return {
    issues: state.issues,
    total: state.total,
    hasMore: state.hasMore,
    error: state.error,
    status: loadStatus,
    loadingMore,
    moreError,
    loadMore,
    reload,
    patchIssue
  }
}