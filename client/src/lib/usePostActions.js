import { useCallback, useRef, useState } from 'react'
import { api } from './api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'

/**
 * Me too and report for the feed and the detail drawer.
 * patchPost(id, changes) updates the post on screen.
 *
 * Me too is optimistic: the count and the button change at once, then the server answers.
 * If the server refuses, the change is rolled back and a toast says why.
 * "Already said me too" is not an error: the screen simply shows the server's real count.
 */
export function usePostActions(patchPost) {
  const toast = useToast()
  const { requireAction } = useAuth()
  const [reportTarget, setReportTarget] = useState(null)
  const inFlight = useRef(new Set())

  const meToo = useCallback(
    (post) => {
      requireAction('me_too', async () => {
        if (post.mine) {
          toast('You cannot support your own post.', 'info')
          return
        }

        if (post.supported || inFlight.current.has(post.id)) return

        inFlight.current.add(post.id)
        patchPost(post.id, { supported: true, upvotes: post.upvotes + 1 })

        try {
          const data = await api(`/posts/${post.id}/upvote`, { method: 'POST' })
          patchPost(post.id, { supported: true, upvotes: data.upvotes })
        } catch (error) {
          if (error.code === 'ALREADY_SUPPORTED') {
            patchPost(post.id, { supported: true, upvotes: error.details.upvotes ?? post.upvotes })
          } else {
            patchPost(post.id, { supported: false, upvotes: post.upvotes })
            // A 401 already opens the login window by itself
            if (error.status !== 401) toast(error.message, 'error')
          }
        } finally {
          inFlight.current.delete(post.id)
        }
      })
    },
    [requireAction, patchPost, toast]
  )

  const report = useCallback(
    (post) => {
      requireAction('report_post', () => {
        if (post.mine) {
          toast('You cannot report your own post.', 'info')
          return
        }

        if (post.reported) {
          toast('You already reported this post. A moderator will review it.', 'info')
          return
        }

        setReportTarget(post)
      })
    },
    [requireAction, toast]
  )

  const closeReport = useCallback(() => setReportTarget(null), [])
  const markReported = useCallback((id) => patchPost(id, { reported: true }), [patchPost])

  return { meToo, report, reportTarget, closeReport, markReported }
}