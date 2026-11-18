import { useState } from 'react'
import { CircleAlert, LoaderCircle, Trash2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const dangerButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#a84300] px-6 text-sm font-semibold text-white transition hover:bg-[#8a3600] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D55E00] disabled:cursor-wait disabled:opacity-70'

// Delete confirmation (FR6). The server blanks the text and marks the post deleted.
export default function DeleteConfirmModal({ post, onClose, onDeleted, onExpired }) {
  const toast = useToast()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const remove = async () => {
    if (submitting) return

    setError('')
    setSubmitting(true)

    try {
      const data = await api(`/posts/${post.id}`, { method: 'DELETE' })

      toast(data.message, 'success')
      onDeleted(post.id)
      onClose()
    } catch (err) {
      setSubmitting(false)

      if (err.code === 'EDIT_WINDOW_CLOSED' || err.code === 'NOT_FOUND') {
        toast(err.message, 'error')
        onExpired()
        onClose()
        return
      }

      setError(err.message)
    }
  }

  return (
    <Modal titleId="delete-title" title="Delete this post?" icon={Trash2} onClose={onClose}>
      <p className="text-sm text-text-muted">
        This removes your post from the feed. It cannot be undone, and it still counts toward your 5 posts per
        hour.
      </p>

      <p className="mt-4 rounded-xl bg-mist p-3 text-sm text-text-main">
        <span className="font-semibold text-ink-teal">{post.target}: </span>
        <span className="wrap-break-word">{post.content.length > 140 ? `${post.content.slice(0, 140)}...` : post.content}</span>
      </p>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} data-autofocus="" className={secondaryButton}>
          Keep it
        </button>
        <button type="button" onClick={remove} disabled={submitting} className={dangerButton}>
          {submitting ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Trash2 size={16} aria-hidden="true" />}
          {submitting ? 'Deleting...' : 'Delete post'}
        </button>
      </div>
    </Modal>
  )
}