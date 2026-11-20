import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const EMPTY = { key: null, poll: null, clockOffset: 0, error: '' }

/**
 * One poll with its options. When the person is signed in it also says whether they voted and what they chose.
 *   phase 'loading'  nothing to show yet
 *   phase 'ready'    the poll is there (a reload keeps showing the old data until the new data arrives)
 *   phase 'error'    the poll could not be loaded (for example it does not exist)
 * patchPoll(changes) updates the poll on screen, reload() fetches it again.
 */
export function usePoll({ pollId, viewer = '', enabled = true }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)

  const key = `${pollId}|${viewer}|${reloadKey}`
  const active = enabled && Boolean(pollId)

  useEffect(() => {
    if (!active) return undefined

    const controller = new AbortController()

    // silent: a stale token on this public page must not open the login window
    api(`/polls/${pollId}`, { silent: true, signal: controller.signal })
      .then((data) => {
        setState({ key, poll: data.poll, clockOffset: Date.parse(data.serverTime) - Date.now(), error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, poll: null, clockOffset: 0, error: error.message })
      })

    return () => controller.abort()
  }, [active, key, pollId])

  const settled = state.key === key
  const poll = state.poll && state.poll.id === pollId ? state.poll : null

  let phase = 'loading'
  if (poll) phase = 'ready'
  else if (settled && state.error) phase = 'error'

  const patchPoll = useCallback((changes) => {
    setState((current) => (current.poll ? { ...current, poll: { ...current.poll, ...changes } } : current))
  }, [])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { poll, phase, error: settled ? state.error : '', clockOffset: state.clockOffset, patchPoll, reload }
}