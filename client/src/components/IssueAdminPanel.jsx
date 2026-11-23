import { useState } from 'react'
import { CircleAlert, LoaderCircle, Send, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api.js'
import { ADMIN_STATUS_ACTIONS } from '../lib/issues.js'
import { useToast } from './Toast.jsx'

const NOTE_MAX = 200
const RESPONSE_MAX = 2000

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const fieldClass =
  'mt-2 w-full resize-y rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal'

// Admin only (the page decides who sees it, and the server checks the role again):
// change the status along the allowed steps, and post an official response.
// onChanged() reloads the issue after a change.
export default function IssueAdminPanel({ issue, onChanged }) {
  const toast = useToast()

  const [note, setNote] = useState('')
  const [pending, setPending] = useState('')
  const [statusError, setStatusError] = useState('')

  const [reply, setReply] = useState('')
  const [replying, setReplying] = useState(false)
  const [replyError, setReplyError] = useState('')

  const changeStatus = async (next) => {
    if (pending) return

    const trimmed = note.trim()

    // The server needs a reason to reopen, so the person hears it before waiting for the answer
    if (next === 'open' && trimmed.length < 3) {
      setStatusError('Give a reason of at least 3 characters to reopen an issue.')
      return
    }

    setStatusError('')
    setPending(next)

    try {
      const body = { status: next }
      if (trimmed) body.note = trimmed

      const data = await api(`/issues/${issue.id}/status`, { method: 'PATCH', body })

      toast(data.message, 'success')
      setNote('')
      onChanged()
    } catch (error) {
      if (error.code === 'INVALID_TRANSITION') {
        // Someone else changed it first. Show what is true now.
        toast(error.message, 'error')
        onChanged()
      } else if (error.status !== 401) {
        // A 401 opens the login window by itself
        setStatusError(error.message)
      }
    } finally {
      setPending('')
    }
  }

  const postReply = async () => {
    if (replying) return

    const trimmed = reply.trim()

    if (trimmed.length === 0) {
      setReplyError('Write the response first.')
      return
    }

    setReplyError('')
    setReplying(true)

    try {
      const data = await api(`/issues/${issue.id}/responses`, { method: 'POST', body: { body: trimmed } })

      toast(data.message, 'success')
      setReply('')
      onChanged()
    } catch (error) {
      if (error.status !== 401) setReplyError(error.message)
    } finally {
      setReplying(false)
    }
  }

  const next = issue.nextStatuses || []

  return (
    <section aria-labelledby="admin-panel-title" className="lp-card mt-4 border-deep-teal p-5 sm:p-6">
      <h2 id="admin-panel-title" className="flex items-center gap-2 font-heading text-lg font-bold text-ink-teal">
        <ShieldCheck size={18} aria-hidden="true" className="text-deep-teal" />
        Admin controls
      </h2>
      <p className="mt-1 text-xs text-text-muted">Only admins see this. Every change is saved in the history and the audit log.</p>

      {/* Status */}
      <div className="mt-4">
        <label htmlFor="admin-note" className="text-sm font-semibold text-ink-teal">
          Note <span className="font-normal text-text-muted">(optional, needed to reopen)</span>
        </label>
        <textarea
          id="admin-note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value)
            setStatusError('')
          }}
          maxLength={NOTE_MAX}
          rows={2}
          placeholder="What changed? Students see this in the history."
          className={fieldClass}
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {note.length} / {NOTE_MAX}
        </p>

        {statusError && (
          <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-[#a84300]">
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {statusError}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          {next.length === 0 && <p className="text-sm text-text-muted">No status change is available.</p>}

          {next.map((status, index) => (
            <button
              key={status}
              type="button"
              onClick={() => changeStatus(status)}
              disabled={Boolean(pending)}
              className={index === 0 ? primaryButton : secondaryButton}
            >
              {pending === status && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
              {ADMIN_STATUS_ACTIONS[status] || status}
            </button>
          ))}
        </div>
      </div>

      {/* Official response */}
      <div className="mt-6 border-t border-[#efe9db] pt-5">
        <label htmlFor="admin-reply" className="text-sm font-semibold text-ink-teal">
          Official response
        </label>
        <textarea
          id="admin-reply"
          value={reply}
          onChange={(event) => {
            setReply(event.target.value)
            setReplyError('')
          }}
          maxLength={RESPONSE_MAX}
          rows={4}
          placeholder="Public reply from the university. Students who follow this issue are notified."
          className={fieldClass}
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {reply.length} / {RESPONSE_MAX}
        </p>

        {replyError && (
          <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-[#a84300]">
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {replyError}
          </p>
        )}

        <button type="button" onClick={postReply} disabled={replying} className={`${primaryButton} mt-3`}>
          {replying ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Send size={16} aria-hidden="true" />}
          {replying ? 'Posting...' : 'Post response'}
        </button>
      </div>
    </section>
  )
}