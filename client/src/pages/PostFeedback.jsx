import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Info,
  Lock,
  LoaderCircle,
  MapPin,
  Pencil,
  Send,
  ShieldCheck,
  Star
} from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'
import { CATEGORIES, CATEGORY_BY_VALUE } from '../lib/feed.js'
import {
  CATEGORY_HELP,
  EMPTY_FORM,
  FIELD_FOCUS_ID,
  FIELD_STEP,
  LIMITS,
  TARGET_SUGGESTIONS,
  findPersonalDetails,
  validateTopic,
  validateWrite
} from '../lib/postForm.js'
import { useBuildings } from '../lib/useBuildings.js'
import FormStepper from '../components/FormStepper.jsx'
import CharacterRing from '../components/CharacterRing.jsx'
import StarRatingInput from '../components/StarRatingInput.jsx'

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

// ---------------------------------------------------------------
// Step 1: category and target
// ---------------------------------------------------------------
function StepTopic({ form, errors, update }) {
  const suggestions = form.category ? TARGET_SUGGESTIONS[form.category] : []

  return (
    <div className="space-y-6">
      <fieldset aria-describedby={errors.category ? 'error-category' : undefined}>
        <legend className="text-sm font-semibold text-ink-teal">What is this about?</legend>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {CATEGORIES.map((item) => {
            const Icon = item.icon
            const selected = form.category === item.value

            return (
              <label
                key={item.value}
                className={`relative flex cursor-pointer flex-col gap-1.5 rounded-2xl border-2 p-3.5 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-deep-teal last:odd:col-span-2 sm:last:odd:col-span-1 ${
                  selected ? 'border-deep-teal bg-mist' : 'border-[#e7e1d3] bg-white hover:border-deep-teal'
                }`}
              >
                <input
                  id={`category-${item.value}`}
                  type="radio"
                  name="category"
                  value={item.value}
                  checked={selected}
                  onChange={() => update('category', item.value)}
                  className="sr-only"
                />
                <span className="flex items-center gap-2 text-sm font-semibold text-ink-teal">
                  <Icon size={18} aria-hidden="true" className="text-deep-teal" />
                  {item.label}
                </span>
                <span className="text-xs leading-snug text-text-muted">{CATEGORY_HELP[item.value]}</span>
              </label>
            )
          })}
        </div>

        <FieldError id="error-category" message={errors.category} />
      </fieldset>

      <div>
        <label htmlFor="field-target" className="text-sm font-semibold text-ink-teal">
          Target
        </label>
        <p id="hint-target" className="mt-0.5 text-xs text-text-muted">
          Where or what is it about? For example CS-332, Library or Cafeteria.
        </p>
        <input
          id="field-target"
          type="text"
          value={form.target}
          onChange={(event) => update('target', event.target.value)}
          maxLength={LIMITS.targetMax}
          autoComplete="off"
          placeholder="CS-332, Library, Cafeteria..."
          aria-invalid={Boolean(errors.target)}
          aria-describedby={`hint-target${errors.target ? ' error-target' : ''}`}
          className={`${inputClass} mt-2 ${errors.target ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
        />
        <FieldError id="error-target" message={errors.target} />

        {suggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-muted">Suggestions:</span>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => update('target', suggestion)}
                className="rounded-full border border-[#e7e1d3] bg-white px-3 py-1 text-xs font-medium text-text-main transition hover:border-deep-teal hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {form.category === 'faculty' && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-vanilla p-3 text-xs text-text-main">
            <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
            Faculty feedback uses a course or topic as the target. Please do not type a person&apos;s name.
          </p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// Step 2: text, rating, optional building
// ---------------------------------------------------------------
function StepWrite({ form, errors, update }) {
  const buildings = useBuildings()
  const found = findPersonalDetails(form.content)

  return (
    <div className="space-y-6">
      <div>
        <label htmlFor="field-content" className="text-sm font-semibold text-ink-teal">
          Your feedback
        </label>
        <textarea
          id="field-content"
          value={form.content}
          onChange={(event) => update('content', event.target.value)}
          maxLength={LIMITS.contentMax}
          rows={7}
          placeholder="What happened, and what would make it better?"
          aria-invalid={Boolean(errors.content)}
          aria-describedby={`note-masking${errors.content ? ' error-content' : ''}`}
          className={`mt-2 w-full resize-y rounded-xl border bg-white p-4 text-[15px] leading-relaxed text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal ${
            errors.content ? 'border-[#D55E00]' : 'border-[#e7e1d3]'
          }`}
        />
        <FieldError id="error-content" message={errors.content} />

        <div className="mt-3">
          <CharacterRing count={form.content.length} />
        </div>

        <div id="note-masking" className="mt-3 space-y-2 rounded-xl bg-mist p-3 text-xs leading-relaxed text-text-main">
          <p className="flex items-start gap-2">
            <ShieldCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
            <span>
              We automatically hide emails, phone numbers, links, ID numbers and a title followed by a name
              (like &quot;Dr. Name&quot;). This cannot catch every name, so please do not type anyone&apos;s
              name.
            </span>
          </p>
          {found.length > 0 && (
            <p role="status" className="flex items-start gap-2 font-medium text-ink-teal">
              <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                This looks like it has {found.join(', ')}. It will be replaced with [hidden] when you post.
              </span>
            </p>
          )}
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-ink-teal" id="label-rating">
          Your rating
        </p>
        <div className="mt-1">
          <StarRatingInput
            value={form.rating}
            onChange={(value) => update('rating', value)}
            invalid={Boolean(errors.rating)}
            describedBy={errors.rating ? 'error-rating' : undefined}
          />
        </div>
        <FieldError id="error-rating" message={errors.rating} />
      </div>

      <div>
        <label htmlFor="field-building" className="text-sm font-semibold text-ink-teal">
          Building <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <p className="mt-0.5 text-xs text-text-muted">
          Only the building is saved, never an exact position. It helps the campus map.
        </p>
        <select
          id="field-building"
          value={form.buildingId}
          onChange={(event) => update('buildingId', event.target.value)}
          disabled={buildings.status !== 'ready'}
          className={`${inputClass} mt-2 border-[#e7e1d3]`}
        >
          <option value="">
            {buildings.status === 'loading'
              ? 'Loading buildings...'
              : buildings.status === 'error'
                ? 'Building list unavailable'
                : 'No specific building'}
          </option>
          {buildings.buildings.map((building) => (
            <option key={building.id} value={building.id}>
              {building.name}
            </option>
          ))}
        </select>

        {buildings.status === 'error' && (
          <p className="mt-1.5 text-xs text-text-muted">You can skip this and still post.</p>
        )}

        {form.buildingId && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="field-floor" className="text-xs font-semibold text-ink-teal">
                Floor <span className="font-normal text-text-muted">(optional)</span>
              </label>
              <input
                id="field-floor"
                type="text"
                value={form.floor}
                onChange={(event) => update('floor', event.target.value)}
                maxLength={LIMITS.floorMax}
                placeholder="2"
                autoComplete="off"
                className={`${inputClass} mt-1 ${errors.floor ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
              />
              <FieldError id="error-floor" message={errors.floor} />
            </div>
            <div>
              <label htmlFor="field-room" className="text-xs font-semibold text-ink-teal">
                Room <span className="font-normal text-text-muted">(optional)</span>
              </label>
              <input
                id="field-room"
                type="text"
                value={form.room}
                onChange={(event) => update('room', event.target.value)}
                maxLength={LIMITS.roomMax}
                placeholder="204"
                autoComplete="off"
                className={`${inputClass} mt-1 ${errors.room ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
              />
              <FieldError id="error-room" message={errors.room} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// Step 3: review, privacy notice and submit
// ---------------------------------------------------------------
function ReviewRow({ label, onEdit, children }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#efe9db] py-3 last:border-b-0">
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</dt>
        <dd className="mt-1 wrap-break-word text-sm text-text-main">{children}</dd>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
      >
        <Pencil size={12} aria-hidden="true" />
        Edit<span className="sr-only"> {label}</span>
      </button>
    </div>
  )
}

function StepReview({ form, goToStep }) {
  const buildings = useBuildings()
  const category = CATEGORY_BY_VALUE[form.category]
  const building = buildings.buildings.find((item) => item.id === form.buildingId)

  const place = [building ? building.name : null, form.floor.trim() && `Floor ${form.floor.trim()}`, form.room.trim() && `Room ${form.room.trim()}`]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="space-y-5">
      <dl className="rounded-2xl border border-[#e7e1d3] bg-white px-4">
        <ReviewRow label="Category" onEdit={() => goToStep(1)}>
          {category ? category.label : ''}
        </ReviewRow>
        <ReviewRow label="Target" onEdit={() => goToStep(1)}>
          {form.target.trim()}
        </ReviewRow>
        <ReviewRow label="Rating" onEdit={() => goToStep(2)}>
          <span className="flex items-center gap-1.5">
            <span role="img" aria-label={`${form.rating} out of 5 stars`} className="flex">
              {[1, 2, 3, 4, 5].map((value) => (
                <Star
                  key={value}
                  size={16}
                  aria-hidden="true"
                  className={value <= form.rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
                  fill={value <= form.rating ? 'currentColor' : 'none'}
                />
              ))}
            </span>
            {form.rating} of 5
          </span>
        </ReviewRow>
        <ReviewRow label="Feedback" onEdit={() => goToStep(2)}>
          <span className="whitespace-pre-line">{form.content.trim()}</span>
        </ReviewRow>
        <ReviewRow label="Building" onEdit={() => goToStep(2)}>
          {place ? (
            <span className="flex items-center gap-1.5">
              <MapPin size={14} aria-hidden="true" className="shrink-0 text-text-muted" />
              {place}
            </span>
          ) : (
            <span className="text-text-muted">Not set</span>
          )}
        </ReviewRow>
      </dl>

      <div className="rounded-2xl bg-vanilla p-4 text-sm text-text-main">
        <p className="flex items-center gap-2 font-semibold text-ink-teal">
          <ShieldCheck size={18} aria-hidden="true" />
          Privacy notice
        </p>
        <p className="mt-2 leading-relaxed">
          Your university account is used for verification, but your identity is not shown with your post.
          Your post is stored under a one-way code, so staff cannot see who wrote it.
        </p>
        <p className="mt-2 leading-relaxed">
          You can edit or delete your post for 10 minutes after posting. Personal details we detect are
          replaced with [hidden]. This cannot catch every name.
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// The page. The form state lives here, so a session that expires mid-form does not lose the draft.
// ---------------------------------------------------------------
const STEP_TITLES = {
  1: 'What is your feedback about?',
  2: 'Tell us what happened',
  3: 'Review and post'
}

export default function PostFeedback() {
  const navigate = useNavigate()
  const toast = useToast()
  const { user, loading, requireAction } = useAuth()

  const [step, setStep] = useState(1)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [focusRequest, setFocusRequest] = useState(null)

  // Moves focus after a step change or a validation problem (keyboard and screen reader friendly)
  useEffect(() => {
    if (!focusRequest) return

    const element = document.getElementById(focusRequest.id)
    if (element) element.focus()
  }, [focusRequest])

  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setSubmitError('')
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  const goToStep = (next) => {
    setErrors({})
    setSubmitError('')
    setStep(next)
    setFocusRequest({ id: 'step-heading' })
  }

  const goNext = () => {
    const found = step === 1 ? validateTopic(form) : validateWrite(form)
    const fields = Object.keys(found)

    if (fields.length > 0) {
      setErrors(found)
      setFocusRequest({ id: FIELD_FOCUS_ID[fields[0]] })
      return
    }

    goToStep(step + 1)
  }

  const handleSubmit = async () => {
    if (submitting) return

    setSubmitError('')
    setSubmitting(true)

    const body = {
      category: form.category,
      target: form.target.trim(),
      rating: form.rating,
      content: form.content.trim()
    }

    if (form.buildingId) {
      body.buildingId = form.buildingId
      if (form.floor.trim()) body.floor = form.floor.trim()
      if (form.room.trim()) body.room = form.room.trim()
    }

    try {
      const data = await api('/posts', { method: 'POST', body })

      toast(data.message, data.post.status === 'held' ? 'info' : 'success')

      // The feed loads fresh when it opens, so the new post is at the top of the newest list
      navigate('/feedback')
    } catch (error) {
      setSubmitting(false)

      const field = error.details && error.details.field

      if (error.status === 400 && field && FIELD_STEP[field]) {
        setErrors({ [field]: error.message })
        setStep(FIELD_STEP[field])
        setFocusRequest({ id: FIELD_FOCUS_ID[field] })
        return
      }

      // 401 (the gate modal opens by itself), 403, 409 duplicate, 429 rate limit, network problems
      setSubmitError(error.message)
    }
  }

  const allowed = gateStatus(user, 'post_feedback') === 'ok'

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Post feedback</h1>
        <p className="mt-2 text-text-muted">Anonymous and quick. Your name is never shown with your post.</p>

        {loading ? (
          <div role="status" className="lp-card mt-6 p-8 text-center text-sm text-text-muted">
            Checking your session...
          </div>
        ) : !allowed ? (
          <div className="lp-card mt-6 flex flex-col items-center p-8 text-center">
            <Lock size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Sign in to post feedback</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              Posting needs a student account with a verified university email. Everyone can still read the feed.
            </p>
            <button type="button" onClick={() => requireAction('post_feedback', () => {})} className={`${primaryButton} mt-5`}>
              <Lock size={15} aria-hidden="true" />
              Sign in or join
            </button>
          </div>
        ) : (
          <div className="lp-card mt-6 p-5 sm:p-8">
            <FormStepper current={step} />

            <h2
              id="step-heading"
              tabIndex={-1}
              className="mt-6 font-heading text-xl font-bold text-ink-teal outline-none sm:text-2xl"
            >
              {STEP_TITLES[step]}
            </h2>

            <div key={step} className="ui-fade mt-5">
              {step === 1 && <StepTopic form={form} errors={errors} update={update} />}
              {step === 2 && <StepWrite form={form} errors={errors} update={update} />}
              {step === 3 && <StepReview form={form} goToStep={goToStep} />}
            </div>

            {submitError && (
              <p
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-xl border border-[#D55E00] bg-[#fbece1] p-3 text-sm text-[#a84300]"
              >
                <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                {submitError}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              {step === 1 ? (
                <button type="button" onClick={() => navigate('/feedback')} className={secondaryButton}>
                  Cancel
                </button>
              ) : (
                <button type="button" onClick={() => goToStep(step - 1)} disabled={submitting} className={secondaryButton}>
                  <ArrowLeft size={16} aria-hidden="true" />
                  Back
                </button>
              )}

              {step < 3 ? (
                <button type="button" onClick={goNext} className={primaryButton}>
                  Next
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" onClick={handleSubmit} disabled={submitting} className={primaryButton}>
                  {submitting ? (
                    <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Send size={16} aria-hidden="true" />
                  )}
                  {submitting ? 'Posting...' : 'Post anonymously'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}