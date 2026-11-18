import { useState } from 'react'
import { CircleAlert, Info, LoaderCircle, Pencil, Save } from 'lucide-react'
import { api } from '../lib/api.js'
import { LIMITS, findPersonalDetails, validateWrite } from '../lib/postForm.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'
import CharacterRing from './CharacterRing.jsx'
import StarRatingInput from './StarRatingInput.jsx'

const inputClass =
  'h-11 w-full rounded-xl border bg-white px-4 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

function FieldError({ id, message }) {
  if (!message) return null

  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-[#a84300]">
      <CircleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  )
}

// Edit window (FR6): text, rating and target can be changed while the countdown is running.
// Only the fields that really changed are sent. The server checks the window again and rescoring happens there.
export default function EditPostModal({ post, onClose, onSaved, onExpired }) {
  const toast = useToast()
  const [target, setTarget] = useState(post.target)
  const [rating, setRating] = useState(post.rating)
  const [content, setContent] = useState(post.content)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const found = findPersonalDetails(content)

  const clear = (field) => {
    setSubmitError('')
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  const save = async () => {
    if (submitting) return

    const problems = {}
    const trimmedTarget = target.trim()

    if (trimmedTarget.length < LIMITS.targetMin || trimmedTarget.length > LIMITS.targetMax) {
      problems.target = 'Target must be 2 to 100 characters (for example CS-332, Library or Cafeteria).'
    }

    const writeProblems = validateWrite({ content, rating, floor: '', room: '' })
    if (writeProblems.content) problems.content = writeProblems.content
    if (writeProblems.rating) problems.rating = writeProblems.rating

    if (Object.keys(problems).length > 0) {
      setErrors(problems)
      return
    }

    const changes = {}
    if (trimmedTarget !== post.target) changes.target = trimmedTarget
    if (rating !== post.rating) changes.rating = rating
    if (content.trim() !== post.content) changes.content = content.trim()

    if (Object.keys(changes).length === 0) {
      toast('Nothing was changed.', 'info')
      onClose()
      return
    }

    setSubmitError('')
    setSubmitting(true)

    try {
      const data = await api(`/posts/${post.id}`, { method: 'PATCH', body: changes })

      onSaved(
        {
          target: data.post.target,
          rating: data.post.rating,
          content: data.post.content,
          status: data.post.status,
          sentiment: data.post.sentiment
        },
        data.message
      )
      onClose()
    } catch (error) {
      setSubmitting(false)

      if (error.code === 'EDIT_WINDOW_CLOSED' || error.code === 'NOT_FOUND') {
        toast(error.message, 'error')
        onExpired()
        onClose()
        return
      }

      const field = error.details && error.details.field

      if (error.status === 400 && field) {
        setErrors({ [field]: error.message })
        return
      }

      // A 401 opens the login window by itself. The draft stays in this dialog.
      setSubmitError(error.message)
    }
  }

  return (
    <Modal titleId="edit-title" title="Edit your post" icon={Pencil} size="lg" onClose={onClose}>
      <div className="space-y-5">
        <div>
          <label htmlFor="edit-target" className="text-sm font-semibold text-ink-teal">
            Target
          </label>
          <input
            id="edit-target"
            type="text"
            value={target}
            onChange={(event) => {
              setTarget(event.target.value)
              clear('target')
            }}
            maxLength={LIMITS.targetMax}
            autoComplete="off"
            aria-invalid={Boolean(errors.target)}
            className={`${inputClass} mt-2 ${errors.target ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
          />
          <FieldError id="edit-error-target" message={errors.target} />
        </div>

        <div>
          <p className="text-sm font-semibold text-ink-teal">Your rating</p>
          <StarRatingInput
            value={rating}
            onChange={(value) => {
              setRating(value)
              clear('rating')
            }}
            invalid={Boolean(errors.rating)}
            describedBy={errors.rating ? 'edit-error-rating' : undefined}
          />
          <FieldError id="edit-error-rating" message={errors.rating} />
        </div>

        <div>
          <label htmlFor="edit-content" className="text-sm font-semibold text-ink-teal">
            Your feedback
          </label>
          <textarea
            id="edit-content"
            value={content}
            onChange={(event) => {
              setContent(event.target.value)
              clear('content')
            }}
            maxLength={LIMITS.contentMax}
            rows={6}
            aria-invalid={Boolean(errors.content)}
            className={`mt-2 w-full resize-y rounded-xl border bg-white p-4 text-[15px] leading-relaxed text-text-main focus:border-deep-teal focus:outline-2 focus:outline-bright-teal ${
              errors.content ? 'border-[#D55E00]' : 'border-[#e7e1d3]'
            }`}
          />
          <FieldError id="edit-error-content" message={errors.content} />

          <div className="mt-3">
            <CharacterRing count={content.length} />
          </div>

          {found.length > 0 && (
            <p role="status" className="mt-3 flex items-start gap-2 rounded-xl bg-mist p-3 text-xs font-medium text-ink-teal">
              <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
              This looks like it has {found.join(', ')}. It will be replaced with [hidden] when you save.
            </p>
          )}
        </div>

        {submitError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#D55E00] bg-[#fbece1] p-3 text-sm text-[#a84300]"
          >
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {submitError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={submitting} className={primaryButton}>
            {submitting ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Save size={16} aria-hidden="true" />}
            {submitting ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </div>
    </Modal>
  )
}