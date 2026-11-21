import { useState } from 'react'
import { Ban, CircleAlert, CircleX, LoaderCircle } from 'lucide-react'
import { api } from '../lib/api.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const dangerButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#a84300] px-6 text-sm font-semibold text-white transition hover:bg-[#8a3600] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D55E00] disabled:cursor-wait disabled:opacity-70'

const REASON_MAX = 200

// kind: 'reject' or 'ban'. The server does the work and writes the audit row in the same transaction.
//   onDone(item, kind, data)   the action worked
//   onStale()                  someone else already handled the post, so the list must refresh
export default function ModerationActionModal({ kind, item, onClose, onDone, onStale }) {
  const toast = useToast()
  const isBan = kind === 'ban'

  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    if (submitting) return

    const trimmed = reason.trim()

    if (isBan && trimmed.length < 3) {
      setError('Give a reason of at least 3 characters. It goes into the audit log.')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      const data = await api(`/staff/posts/${item.id}/${kind}`, { method: 'POST', body: { reason: trimmed } })

      onDone(item, kind, data)
      onClose()
    } catch (err) {
      setSubmitting(false)

      if (err.code === 'ALREADY_HANDLED' || err.code === 'NOT_FOUND') {
        toast(err.message, 'info')
        onStale()
        onClose()
        return
      }

      // A 401 opens the login window by itself
      setError(err.message)
    }
  }

  const sameAuthor = item.sameAuthorHeld || 0

  return (
    <Modal
      titleId="moderation-action-title"
      title={isBan ? 'Ban this pseudonym?' : 'Reject this post?'}
      icon={isBan ? Ban : CircleX}
      onClose={onClose}
    >
      {isBan ? (
        <div className="space-y-2 text-sm text-text-muted">
          <p>
            The pseudonym behind this post will no longer be able to post, say me too, report or vote. You will never
            see who it is.
          </p>
          <p>
            This post
            {sameAuthor > 0 ? ` and ${sameAuthor} other held ${sameAuthor === 1 ? 'post' : 'posts'} from it` : ''} will be
            rejected. Posts that are already live stay live.
          </p>
        </div>
      ) : (
        <p className="text-sm text-text-muted">The post will be hidden from the feed. The author sees it as not published.</p>
      )}

      <p className="mt-4 rounded-xl bg-mist p-3 text-sm text-text-main">
        <span className="font-semibold text-ink-teal">{item.target}: </span>
        <span className="wrap-break-word">{item.content.length > 140 ? `${item.content.slice(0, 140)}...` : item.content}</span>
      </p>

      <div className="mt-4">
        <label htmlFor="moderation-reason" className="text-sm font-semibold text-ink-teal">
          Reason <span className="font-normal text-text-muted">{isBan ? '(needed)' : '(optional)'}</span>
        </label>
        <textarea
          id="moderation-reason"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value)
            setError('')
          }}
          maxLength={REASON_MAX}
          rows={3}
          data-autofocus=""
          placeholder={isBan ? 'Why is this pseudonym being banned?' : 'Why is it being rejected?'}
          className="mt-2 w-full resize-y rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {reason.length} / {REASON_MAX}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={submitting} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={submitting} className={dangerButton}>
          {submitting ? (
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
          ) : isBan ? (
            <Ban size={16} aria-hidden="true" />
          ) : (
            <CircleX size={16} aria-hidden="true" />
          )}
          {submitting ? 'Working...' : isBan ? 'Ban pseudonym' : 'Reject post'}
        </button>
      </div>
    </Modal>
  )
}