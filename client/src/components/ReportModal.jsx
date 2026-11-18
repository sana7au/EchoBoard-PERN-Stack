import { useState } from 'react'
import { CircleAlert, Flag, LoaderCircle, Send } from 'lucide-react'
import { api } from '../lib/api.js'
import { REPORT_DETAILS_MAX, REPORT_REASONS } from '../lib/reportReasons.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// Report window (FR13). One report per person per post: a second report is refused by the server.
export default function ReportModal({ post, onClose, onReported }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    if (submitting) return

    if (!reason) {
      setError('Choose a reason for the report.')
      return
    }

    if (reason === 'other' && details.trim().length < 5) {
      setError('Please add a few words so a moderator understands the problem.')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      const body = { reason }
      if (details.trim()) body.details = details.trim()

      const data = await api(`/posts/${post.id}/report`, { method: 'POST', body })

      toast(data.message, 'success')
      onReported(post.id)
      onClose()
    } catch (err) {
      setSubmitting(false)

      if (err.code === 'ALREADY_REPORTED') {
        toast(err.message, 'info')
        onReported(post.id)
        onClose()
        return
      }

      // A 401 opens the login window, a 403 means the post is yours or you are no longer allowed
      if (err.status === 401 || err.code === 'OWN_POST' || err.code === 'NOT_FOUND') {
        if (err.status !== 401) toast(err.message, 'error')
        onClose()
        return
      }

      setError(err.message)
    }
  }

  return (
    <Modal titleId="report-title" title="Report this post" icon={Flag} onClose={onClose}>
      <p className="text-sm text-text-muted">
        A moderator will review it. Your report is anonymous, and you can report a post only once.
      </p>

      <p className="mt-4 rounded-xl bg-mist p-3 text-sm text-text-main">
        <span className="font-semibold text-ink-teal">{post.target}: </span>
        <span className="wrap-break-word">{post.content.length > 140 ? `${post.content.slice(0, 140)}...` : post.content}</span>
      </p>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink-teal">Why are you reporting it?</legend>

        <div className="mt-2 space-y-2">
          {REPORT_REASONS.map((item, index) => (
            <label
              key={item.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-deep-teal ${
                reason === item.value ? 'border-deep-teal bg-mist' : 'border-[#e7e1d3] bg-white hover:border-deep-teal'
              }`}
            >
              <input
                type="radio"
                name="report-reason"
                value={item.value}
                checked={reason === item.value}
                onChange={() => {
                  setReason(item.value)
                  setError('')
                }}
                data-autofocus={index === 0 ? '' : undefined}
                className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
              />
              <span>
                <span className="block text-sm font-semibold text-ink-teal">{item.label}</span>
                <span className="block text-xs text-text-muted">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4">
        <label htmlFor="report-details" className="text-sm font-semibold text-ink-teal">
          More details{' '}
          <span className="font-normal text-text-muted">{reason === 'other' ? '(needed)' : '(optional)'}</span>
        </label>
        <textarea
          id="report-details"
          value={details}
          onChange={(event) => {
            setDetails(event.target.value)
            setError('')
          }}
          maxLength={REPORT_DETAILS_MAX}
          rows={3}
          className="mt-2 w-full resize-y rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
          placeholder="What should the moderator know?"
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {details.length} / {REPORT_DETAILS_MAX}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={submitting} className={primaryButton}>
          {submitting ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Send size={16} aria-hidden="true" />}
          {submitting ? 'Sending...' : 'Send report'}
        </button>
      </div>
    </Modal>
  )
}