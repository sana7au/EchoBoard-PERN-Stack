import { useState } from 'react'
import { CircleAlert, LoaderCircle, Scissors } from 'lucide-react'
import { api } from '../lib/api.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'

const NOTE_MAX = 200

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// Split confirmation. The chosen posts leave the issue and become a NEW issue (status open).
// The server does the work in one transaction and writes the audit row.
//   onDone(data)   the split worked, data.issueId is the new issue
//   onStale()      the issue changed in the meantime, so the page must refresh
export default function SplitIssueModal({ issue, postIds, onClose, onDone, onStale }) {
  const toast = useToast()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    if (submitting) return

    setError('')
    setSubmitting(true)

    try {
      const body = { postIds }
      if (note.trim()) body.note = note.trim()

      const data = await api(`/issues/${issue.id}/split`, { method: 'POST', body })

      onDone(data)
      onClose()
    } catch (err) {
      setSubmitting(false)

      if (err.code === 'NOT_FOUND' || err.code === 'ISSUE_RESOLVED') {
        toast(err.message, 'info')
        onStale()
        onClose()
        return
      }

      // A 401 opens the login window by itself
      setError(err.message)
    }
  }

  return (
    <Modal titleId="split-title" title="Split into a new issue?" icon={Scissors} onClose={onClose}>
      <p className="text-sm text-text-muted">
        {postIds.length} {postIds.length === 1 ? 'post moves' : 'posts move'} out of this issue into a new issue. Me-toos
        and official responses stay with the original issue.
      </p>

      <p className="mt-4 rounded-xl bg-mist p-3 text-sm text-text-main">
        <span className="block text-xs font-semibold uppercase tracking-wide text-text-muted">Original issue</span>
        <span className="mt-1 block wrap-break-word font-semibold text-ink-teal">{issue.title}</span>
      </p>

      <div className="mt-4">
        <label htmlFor="split-note" className="text-sm font-semibold text-ink-teal">
          Note <span className="font-normal text-text-muted">(optional, goes into the history and the audit log)</span>
        </label>
        <textarea
          id="split-note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value)
            setError('')
          }}
          maxLength={NOTE_MAX}
          rows={2}
          data-autofocus=""
          className="mt-2 w-full resize-y rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm text-text-main focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {note.length} / {NOTE_MAX}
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
        <button type="button" onClick={submit} disabled={submitting} className={primaryButton}>
          {submitting ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Scissors size={16} aria-hidden="true" />}
          {submitting ? 'Splitting...' : 'Split issue'}
        </button>
      </div>
    </Modal>
  )
}