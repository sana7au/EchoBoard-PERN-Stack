import { useCallback, useRef } from 'react'
import { api } from './api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'

/**
 * Me too on an issue (FR12), for the list and the details page.
 * patchIssue(id, changes) updates the issue on screen.
 *
 * It is optimistic: the count and the button change at once, then the server answers.
 * If the server refuses, the change is rolled back and a toast says why.
 * "Already said me too" is not an error: the screen simply shows the server's real count.
 * Visitors and guests are sent to the gate modal by requireAction, and the action replays after login.
 */
export function useIssueMeToo(patchIssue) {
  const toast = useToast()
  const { requireAction } = useAuth()
  const inFlight = useRef(new Set())

  return useCallback(
    (issue) => {
      requireAction('me_too', async () => {
        if (issue.supported || inFlight.current.has(issue.id)) return

        inFlight.current.add(issue.id)
        patchIssue(issue.id, { supported: true, supporters: issue.supporters + 1 })

        try {
          const data = await api(`/issues/${issue.id}/upvote`, { method: 'POST' })
          patchIssue(issue.id, { supported: true, supporters: data.supporters })
        } catch (error) {
          if (error.code === 'ALREADY_SUPPORTED') {
            patchIssue(issue.id, { supported: true, supporters: error.details.supporters ?? issue.supporters })
          } else {
            patchIssue(issue.id, { supported: false, supporters: issue.supporters })
            // A 401 already opens the login window by itself
            if (error.status !== 401) toast(error.message, 'error')
          }
        } finally {
          inFlight.current.delete(issue.id)
        }
      })
    },
    [requireAction, patchIssue, toast]
  )
}