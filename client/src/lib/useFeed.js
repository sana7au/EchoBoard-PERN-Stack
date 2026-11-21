import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { PAGE_SIZE } from './feed.js'

// Builds the query string for GET /api/posts. Empty filters are left out.
function buildQuery({ q, category, sentiment, buildingId, sort }, cursor) {
  const params = new URLSearchParams()

  params.set('limit', String(PAGE_SIZE))
  params.set('sort', sort)

  if (q) params.set('q', q)
  if (category) params.set('category', category)
  if (sentiment) params.set('sentiment', sentiment)
  if (buildingId) params.set('buildingId', buildingId)
  if (cursor) params.set('cursor', cursor)

  return params.toString()
}

const EMPTY = { key: null, posts: [], nextCursor: null, hasMore: false, error: '' }
const NO_MORE = { key: null, loading: false, error: '' }

/**
 * Loads the public feed and keeps it in step with the filters.
 *   status 'loading'     first load, nothing to show yet (skeleton cards)
 *   status 'refreshing'  filters changed, the old cards stay visible while new ones load
 *   status 'ready'       done
 *   status 'error'       the first page failed
 * loadMore() appends the next page using the cursor from the API.
 * patchPost(id, changes) updates one card in place (used for the optimistic me-too).
 *
 * buildingId: only the feedback of this building ('' for all). The campus map links here (H22).
 * viewer: the signed-in user's id (or ''). The feed is public, but when a token exists it is sent so the
 *         server can mark which posts this person supported, reported or wrote. A new viewer reloads the feed.
 * enabled: false while the session is still being restored, so the feed loads once with the right viewer.
 *
 * Every result is stamped with the key of the filters it was loaded for. The status is worked out from
 * that stamp, so a late answer for old filters can never show up under new ones.
 */
export function useFeed({ q, category, sentiment, buildingId = '', sort, viewer = '', enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState(NO_MORE)
  const moreController = useRef(null)

  const key = `${q}|${category}|${sentiment}|${buildingId}|${sort}|${viewer}|${reloadKey}`

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    // silent: a stale token on this public page must not open the login window
    api(`/posts?${buildQuery({ q, category, sentiment, buildingId, sort }, null)}`, {
      silent: true,
      signal: controller.signal
    })
      .then((data) => {
        setState({ key, posts: data.posts, nextCursor: data.nextCursor, hasMore: data.hasMore, error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key, error: error.message })
      })

    return () => {
      controller.abort()
      if (moreController.current) moreController.current.abort()
    }
  }, [enabled, key, q, category, sentiment, buildingId, sort])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.posts.length > 0 ? 'refreshing' : 'loading'

  const loadingMore = more.key === key && more.loading
  const moreError = more.key === key ? more.error : ''

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || !state.hasMore || !state.nextCursor) return

    const controller = new AbortController()
    moreController.current = controller

    setMore({ key, loading: true, error: '' })

    try {
      const data = await api(`/posts?${buildQuery({ q, category, sentiment, buildingId, sort }, state.nextCursor)}`, {
        silent: true,
        signal: controller.signal
      })

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.posts.map((post) => post.id))

        return {
          ...current,
          posts: [...current.posts, ...data.posts.filter((post) => !seen.has(post.id))],
          nextCursor: data.nextCursor,
          hasMore: data.hasMore
        }
      })

      setMore((current) => (current.key === key ? { key, loading: false, error: '' } : current))
    } catch (error) {
      if (error.name === 'AbortError') return
      setMore((current) => (current.key === key ? { key, loading: false, error: error.message } : current))
    }
  }, [key, q, category, sentiment, buildingId, sort, state, status, loadingMore])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  const patchPost = useCallback((id, changes) => {
    setState((current) => ({
      ...current,
      posts: current.posts.map((post) => (post.id === id ? { ...post, ...changes } : post))
    }))
  }, [])

  return {
    posts: state.posts,
    hasMore: state.hasMore,
    error: state.error,
    status,
    loadingMore,
    moreError,
    loadMore,
    reload,
    patchPost
  }
}