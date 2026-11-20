import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { isConnected, onConnectionChange, subscribeToPoll } from './socket.js'

// While the live connection is down the results are fetched every 5 seconds instead (plan, Section 12).
// The poll still works, only the live feel is reduced.
const FALLBACK_INTERVAL_MS = 5000

/**
 * Live results of one poll.
 * Returns { results, error, connected, refresh }.
 *   results    the same shape as GET /api/polls/:id/results ({ visible, totalVotes, options, ... }),
 *              or null until the first answer arrives
 *   connected  false while the live connection is down (the 5 second refresh runs in that time)
 *   refresh    fetches the results right now (used when a poll opens or closes while the page is open)
 */
export function usePollLive(pollId, { enabled = true } = {}) {
  const [state, setState] = useState({ pollId: null, results: null, error: '' })
  const [connected, setConnected] = useState(() => isConnected())

  const active = Boolean(pollId) && enabled

  useEffect(() => onConnectionChange(setConnected), [])

  // The live subscription: the first results come with the join, the rest as updates
  useEffect(() => {
    if (!active) return undefined

    return subscribeToPoll(pollId, {
      onResults: (results) => setState({ pollId, results, error: '' }),
      onError: (error) => setState({ pollId, results: null, error: error.message })
    })
  }, [pollId, active])

  const refresh = useCallback(() => {
    if (!pollId) return

    api(`/polls/${pollId}/results`, { silent: true })
      .then((data) => setState({ pollId, results: data.results, error: '' }))
      .catch(() => {
        // the live updates or the next refresh will catch up
      })
  }, [pollId])

  // The fallback: only while the connection is down
  useEffect(() => {
    if (!active || connected) return undefined

    const controller = new AbortController()

    const timer = setInterval(() => {
      api(`/polls/${pollId}/results`, { silent: true, signal: controller.signal })
        .then((data) => setState({ pollId, results: data.results, error: '' }))
        .catch(() => {
          // try again at the next tick
        })
    }, FALLBACK_INTERVAL_MS)

    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [pollId, active, connected])

  // Results of an earlier poll are never shown for a new one
  const current = state.pollId === pollId ? state : { results: null, error: '' }

  return { results: current.results, error: current.error, connected, refresh }
}