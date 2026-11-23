import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const EMPTY = { key: null, data: null, error: '' }

/**
 * One issue with its posts, history and responses (GET /api/issues/:id).
 *   phase 'loading'  nothing to show yet
 *   phase 'ready'    the issue is there (a reload keeps showing the old data until the new data arrives)
 *   phase 'error'    the issue could not be loaded (for example it does not exist)
 * data: { issue, posts, postsShown, postsTotal, history, responses }
 * patchIssue(id, changes) updates the issue on screen, reload() fetches it again.
 * viewer: the signed-in user's id (or ''), so "did I say me too?" is right. A new viewer reloads.
 */
export function useIssue({ issueId, viewer = '', enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  const key = `${issueId}|${viewer}|${reloadKey}`
  const active = enabled && Boolean(issueId)

  useEffect(() => {
    if (!active) return undefined

    const controller = new AbortController()

    // silent: a stale token on this public page must not open the login window
    api(`/issues/${issueId}`, { silent: true, signal: controller.signal })
      .then((data) => setState({ key, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [active, key, issueId])

  const settled = state.key === key
  const data = state.data && state.data.issue.id === issueId ? state.data : null

  let phase = 'loading'
  if (data) phase = 'ready'
  else if (settled && state.error) phase = 'error'

  const patchIssue = useCallback((id, changes) => {
    setState((current) =>
      current.data && current.data.issue.id === id
        ? { ...current, data: { ...current.data, issue: { ...current.data.issue, ...changes } } }
        : current
    )
  }, [])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data, phase, error: settled ? state.error : '', patchIssue, reload }
}