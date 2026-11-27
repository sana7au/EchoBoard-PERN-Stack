import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { filtersToQuery } from './analyticsFilters.js'

const EMPTY = { key: null, data: null, error: '' }

/**
 * The heatmap grid (GET /api/staff/analytics/heatmap).
 *   status 'loading'     first load
 *   status 'refreshing'  the filters changed, the old grid stays visible while the new one loads
 *   status 'ready'       done
 *   status 'error'       the request failed
 * data: { weeks, rows, departments, minGroupSize, hiddenCells, range, ... }
 */
export function useHeatmap(filters) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  const query = filtersToQuery(filters)
  const key = `${query}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    // Not silent: if the session expired, the login window opens
    api(`/staff/analytics/heatmap${query ? `?${query}` : ''}`, { signal: controller.signal })
      .then((data) => setState({ key, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [key, query])

  const settled = state.key === key
  const status = settled ? (state.error ? 'error' : 'ready') : state.data ? 'refreshing' : 'loading'

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data: state.data, status, error: settled ? state.error : '', reload }
}

// ---------------------------------------------------------------
// The posts behind one cell (the drawer)
// ---------------------------------------------------------------
export const DRAWER_PAGE_SIZE = 20

const LOADING = { status: 'loading', data: null, posts: [], hasMore: false, error: '' }

function pathFor({ cellDepartment, weekStart, category, sentiment }, offset) {
  const params = new URLSearchParams({
    cellDepartment,
    weekStart,
    limit: String(DRAWER_PAGE_SIZE),
    offset: String(offset)
  })

  if (category) params.set('category', category)
  if (sentiment) params.set('sentiment', sentiment)

  return `/staff/analytics/heatmap/posts?${params.toString()}`
}

/**
 * The posts of one heatmap cell (GET /api/staff/analytics/heatmap/posts).
 *   status 'loading' | 'ready' | 'error'
 * data: { department, weekStart, total, avgSentiment, sentiment, ... }, posts: the cards loaded so far.
 * loadMore() appends the next page. The drawer is mounted fresh for every cell, so no state is carried over.
 */
export function useHeatmapPosts({ cellDepartment, weekStart, category = '', sentiment = '' }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(LOADING)
  const [more, setMore] = useState({ loading: false, error: '' })

  useEffect(() => {
    const controller = new AbortController()

    api(pathFor({ cellDepartment, weekStart, category, sentiment }, 0), { signal: controller.signal })
      .then((data) => setState({ status: 'ready', data, posts: data.posts, hasMore: data.hasMore, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...LOADING, status: 'error', error: error.message })
      })

    return () => controller.abort()
  }, [reloadKey, cellDepartment, weekStart, category, sentiment])

  const loadMore = useCallback(async () => {
    if (more.loading || state.status !== 'ready' || !state.hasMore) return

    setMore({ loading: true, error: '' })

    try {
      const data = await api(pathFor({ cellDepartment, weekStart, category, sentiment }, state.posts.length))

      setState((current) => {
        const seen = new Set(current.posts.map((post) => post.id))

        return {
          ...current,
          posts: [...current.posts, ...data.posts.filter((post) => !seen.has(post.id))],
          hasMore: data.hasMore
        }
      })

      setMore({ loading: false, error: '' })
    } catch (error) {
      setMore({ loading: false, error: error.message })
    }
  }, [more.loading, state, cellDepartment, weekStart, category, sentiment])

  const reload = useCallback(() => {
    setState(LOADING)
    setReloadKey((current) => current + 1)
  }, [])

  return {
    status: state.status,
    data: state.data,
    posts: state.posts,
    hasMore: state.hasMore,
    error: state.error,
    loadingMore: more.loading,
    moreError: more.error,
    loadMore,
    reload
  }
}