import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, CircleAlert, Eye, EyeOff, LoaderCircle, Lock, Plus, Send, Trash2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'
import { TYPE_INFO } from '../lib/polls.js'
import {
  CLOSE_PRESETS,
  FIELD_FOCUS_ID,
  LIMITS,
  TARGET_TYPES,
  buildPayload,
  cleanOptions,
  makeEmptyForm,
  toIso,
  toLocalInput,
  validatePollForm
} from '../lib/pollForm.js'
import PollPreview from '../components/PollPreview.jsx'

const inputClass =
  'h-11 w-full rounded-xl border bg-white px-4 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const chipButton =
  'rounded-full border border-[#e7e1d3] bg-white px-3 py-1 text-xs font-medium text-text-main transition hover:border-deep-teal hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

const cardLabel = (selected) =>
  `flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-deep-teal ${
    selected ? 'border-deep-teal bg-mist' : 'border-[#e7e1d3] bg-white hover:border-deep-teal'
  }`

function FieldError({ id, message }) {
  if (!message) return null

  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-[#a84300]">
      <CircleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  )
}

// The name shown in the preview for the chosen target
function targetLabelFor(form, targets) {
  if (form.targetType === 'department') {
    const found = targets.departments.find((item) => item.id === form.targetId)
    return found ? found.name : 'Choose a department'
  }

  if (form.targetType === 'facility') {
    const found = targets.buildings.find((item) => item.id === form.targetId)
    return found ? found.name : 'Choose a building'
  }

  if (form.targetType === 'course') {
    return form.targetId.trim().toUpperCase() || 'Enter a course code'
  }

  return 'Whole campus'
}

// The staff-only page for creating a poll (FR23). The server checks the role and every rule again.
export default function CreatePoll() {
  const navigate = useNavigate()
  const toast = useToast()
  const { user, loading, requireAction } = useAuth()

  const allowed = !loading && gateStatus(user, 'create_poll') === 'ok'

  const [form, setForm] = useState(() => makeEmptyForm())
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [targets, setTargets] = useState({ status: 'loading', departments: [], buildings: [] })

  // The departments and buildings a poll can target (staff only)
  useEffect(() => {
    if (!allowed) return undefined

    const controller = new AbortController()

    api('/polls/targets', { signal: controller.signal })
      .then((data) => setTargets({ status: 'ready', departments: data.departments, buildings: data.buildings }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setTargets({ status: 'error', departments: [], buildings: [] })
      })

    return () => controller.abort()
  }, [allowed])

  // Changes a field, hides its old error and the old submit error. alsoClear lists other fields to reset the error of.
  const update = (field, value, alsoClear = []) => {
    setForm((current) => ({ ...current, [field]: value }))
    setSubmitError('')
    setErrors((current) => {
      const next = { ...current }
      delete next[field]
      alsoClear.forEach((key) => delete next[key])
      return next
    })
  }

  const setOption = (index, value) => {
    setForm((current) => ({
      ...current,
      options: current.options.map((option, position) => (position === index ? value : option))
    }))
    setSubmitError('')
    setErrors((current) => {
      if (!current.options) return current
      const next = { ...current }
      delete next.options
      return next
    })
  }

  const addOption = () => {
    if (form.options.length >= LIMITS.optionsMax) return
    setForm((current) => ({ ...current, options: [...current.options, ''] }))
  }

  const removeOption = (index) => {
    if (form.options.length <= LIMITS.optionsMin) return
    setForm((current) => ({ ...current, options: current.options.filter((_, position) => position !== index) }))
  }

  const changeTargetType = (value) => {
    setForm((current) => ({ ...current, targetType: value, targetId: '' }))
    setSubmitError('')
    setErrors((current) => {
      const next = { ...current }
      delete next.targetId
      return next
    })
  }

  // "Closes in 1 day" counts from the start time (or from now when the poll starts at once)
  const setCloseIn = (ms) => {
    const opensMs = Date.parse(form.opensAt)
    const base = form.startMode === 'later' && !Number.isNaN(opensMs) && opensMs > Date.now() ? opensMs : Date.now()
    update('closesAt', toLocalInput(base + ms), ['closesAt'])
  }

  const focusField = (field) => {
    const element = document.getElementById(FIELD_FOCUS_ID[field])
    if (element) element.focus()
  }

  const submit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const found = validatePollForm(form, Date.now())
    const fields = Object.keys(found)

    if (fields.length > 0) {
      setErrors(found)
      focusField(fields[0])
      return
    }

    setSubmitError('')
    setSubmitting(true)

    try {
      const data = await api('/polls', { method: 'POST', body: buildPayload(form) })

      toast(data.message, 'success')
      navigate(`/polls/${data.poll.id}`)
    } catch (error) {
      setSubmitting(false)

      const field = error.details && error.details.field

      if (error.status === 400 && field && FIELD_FOCUS_ID[field]) {
        setErrors({ [field]: error.message })
        focusField(field)
        return
      }

      // A 401 opens the login window by itself. The draft stays on this page.
      setSubmitError(error.message)
    }
  }

  const preview = {
    question: form.question.trim(),
    type: form.pollType,
    options: cleanOptions(form.options),
    target: { type: form.targetType, label: targetLabelFor(form, targets) },
    showLive: form.showLive,
    startsLater: form.startMode === 'later',
    opensAt: toIso(form.opensAt),
    closesAt: toIso(form.closesAt)
  }

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <Link
          to="/polls"
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          All polls
        </Link>

        <h1 className="mt-3 font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Create a poll</h1>
        <p className="mt-2 max-w-xl text-text-muted">
          Ask the campus a quick question. Votes are anonymous, and results can be shown live or kept hidden until
          the poll closes.
        </p>

        {loading && (
          <div role="status" className="lp-card mt-6 p-8 text-center text-sm text-text-muted">
            Checking your session...
          </div>
        )}

        {!loading && !allowed && (
          <div className="lp-card mt-6 flex flex-col items-center p-8 text-center">
            <Lock size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
              {user ? 'Moderators and admins only' : 'Sign in to create a poll'}
            </h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              {user
                ? 'Only moderators and admins can create polls. You can still vote in any open poll.'
                : 'Creating a poll needs a moderator or admin account.'}
            </p>
            {user ? (
              <Link to="/polls" className={`${secondaryButton} mt-5`}>
                See all polls
              </Link>
            ) : (
              <button type="button" onClick={() => requireAction('create_poll', () => {})} className={`${primaryButton} mt-5`}>
                <Lock size={15} aria-hidden="true" />
                Sign in
              </button>
            )}
          </div>
        )}

        {allowed && (
          <div className="mt-6 grid gap-6 lg:grid-cols-5">
            <form onSubmit={submit} noValidate className="lp-card space-y-7 p-5 sm:p-6 lg:col-span-3">
              {/* Question */}
              <div>
                <label htmlFor="poll-question" className="text-sm font-semibold text-ink-teal">
                  Question
                </label>
                <textarea
                  id="poll-question"
                  value={form.question}
                  onChange={(event) => update('question', event.target.value)}
                  maxLength={LIMITS.questionMax}
                  rows={2}
                  placeholder="Should the library stay open until midnight during exams?"
                  aria-invalid={Boolean(errors.question)}
                  aria-describedby={errors.question ? 'poll-error-question' : undefined}
                  className={`mt-2 w-full resize-y rounded-xl border bg-white p-3 text-[15px] leading-relaxed text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal ${
                    errors.question ? 'border-[#D55E00]' : 'border-[#e7e1d3]'
                  }`}
                />
                <div className="mt-1 flex items-start justify-between gap-3">
                  <FieldError id="poll-error-question" message={errors.question} />
                  <p className="ml-auto text-xs text-text-muted">
                    {form.question.length} / {LIMITS.questionMax}
                  </p>
                </div>
              </div>

              {/* Poll type */}
              <fieldset>
                <legend className="text-sm font-semibold text-ink-teal">Poll type</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {Object.entries(TYPE_INFO).map(([value, info]) => {
                    const Icon = info.icon
                    const selected = form.pollType === value

                    return (
                      <label key={value} className={cardLabel(selected)}>
                        <input
                          id={`poll-type-${value}`}
                          type="radio"
                          name="poll-type"
                          value={value}
                          checked={selected}
                          onChange={() => update('pollType', value)}
                          className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                        />
                        <span>
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-teal">
                            <Icon size={15} aria-hidden="true" className="text-deep-teal" />
                            {info.label}
                          </span>
                          <span className="mt-0.5 block text-xs text-text-muted">{info.hint}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              {/* Options */}
              <fieldset aria-describedby={errors.options ? 'poll-error-options' : undefined}>
                <legend className="text-sm font-semibold text-ink-teal">
                  Options{' '}
                  <span className="font-normal text-text-muted">
                    ({form.options.length} of {LIMITS.optionsMax})
                  </span>
                </legend>

                <div className="mt-2 space-y-2.5">
                  {form.options.map((option, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <label htmlFor={`poll-option-${index}`} className="sr-only">
                        Option {index + 1}
                      </label>
                      <input
                        id={`poll-option-${index}`}
                        type="text"
                        value={option}
                        onChange={(event) => setOption(index, event.target.value)}
                        maxLength={LIMITS.optionMax}
                        placeholder={`Option ${index + 1}`}
                        autoComplete="off"
                        aria-invalid={Boolean(errors.options)}
                        className={`${inputClass} ${errors.options ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                      />
                      <button
                        type="button"
                        onClick={() => removeOption(index)}
                        disabled={form.options.length <= LIMITS.optionsMin}
                        aria-label={`Remove option ${index + 1}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e7e1d3] bg-white text-text-muted transition hover:border-[#D55E00] hover:text-[#a84300] focus-visible:outline-2 focus-visible:outline-deep-teal disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#e7e1d3] disabled:hover:text-text-muted"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                <FieldError id="poll-error-options" message={errors.options} />

                <button
                  type="button"
                  onClick={addOption}
                  disabled={form.options.length >= LIMITS.optionsMax}
                  className={`${secondaryButton} mt-3 h-10 disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <Plus size={15} aria-hidden="true" />
                  Add option
                </button>
              </fieldset>

              {/* Target */}
              <div>
                <label htmlFor="poll-target-type" className="text-sm font-semibold text-ink-teal">
                  Who is this poll for?
                </label>
                <select
                  id="poll-target-type"
                  value={form.targetType}
                  onChange={(event) => changeTargetType(event.target.value)}
                  className={`${inputClass} mt-2 border-[#e7e1d3]`}
                >
                  {TARGET_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                {form.targetType === 'department' && (
                  <select
                    id="poll-target"
                    value={form.targetId}
                    onChange={(event) => update('targetId', event.target.value)}
                    disabled={targets.status !== 'ready'}
                    aria-label="Department"
                    aria-invalid={Boolean(errors.targetId)}
                    className={`${inputClass} mt-3 ${errors.targetId ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                  >
                    <option value="">
                      {targets.status === 'loading'
                        ? 'Loading departments...'
                        : targets.status === 'error'
                          ? 'Could not load departments'
                          : 'Choose a department'}
                    </option>
                    {targets.departments.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}

                {form.targetType === 'facility' && (
                  <select
                    id="poll-target"
                    value={form.targetId}
                    onChange={(event) => update('targetId', event.target.value)}
                    disabled={targets.status !== 'ready'}
                    aria-label="Building"
                    aria-invalid={Boolean(errors.targetId)}
                    className={`${inputClass} mt-3 ${errors.targetId ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                  >
                    <option value="">
                      {targets.status === 'loading'
                        ? 'Loading buildings...'
                        : targets.status === 'error'
                          ? 'Could not load buildings'
                          : 'Choose a building'}
                    </option>
                    {targets.buildings.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}

                {form.targetType === 'course' && (
                  <input
                    id="poll-target"
                    type="text"
                    value={form.targetId}
                    onChange={(event) => update('targetId', event.target.value)}
                    maxLength={20}
                    placeholder="CS-332"
                    autoComplete="off"
                    aria-label="Course code"
                    aria-invalid={Boolean(errors.targetId)}
                    className={`${inputClass} mt-3 ${errors.targetId ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                  />
                )}

                <FieldError id="poll-error-target" message={errors.targetId} />
              </div>

              {/* Results visibility */}
              <fieldset>
                <legend className="text-sm font-semibold text-ink-teal">Results</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className={cardLabel(form.showLive)}>
                    <input
                      id="poll-visibility-live"
                      type="radio"
                      name="poll-visibility"
                      checked={form.showLive}
                      onChange={() => update('showLive', true)}
                      className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-teal">
                        <Eye size={15} aria-hidden="true" className="text-deep-teal" />
                        Show live
                      </span>
                      <span className="mt-0.5 block text-xs text-text-muted">Everyone sees the bars move while voting.</span>
                    </span>
                  </label>

                  <label className={cardLabel(!form.showLive)}>
                    <input
                      type="radio"
                      name="poll-visibility"
                      checked={!form.showLive}
                      onChange={() => update('showLive', false)}
                      className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-teal">
                        <EyeOff size={15} aria-hidden="true" className="text-deep-teal" />
                        Hide until it closes
                      </span>
                      <span className="mt-0.5 block text-xs text-text-muted">Stops people from following the crowd.</span>
                    </span>
                  </label>
                </div>
              </fieldset>

              {/* Schedule */}
              <fieldset>
                <legend className="text-sm font-semibold text-ink-teal">Schedule</legend>

                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className={cardLabel(form.startMode === 'now')}>
                    <input
                      type="radio"
                      name="poll-start"
                      checked={form.startMode === 'now'}
                      onChange={() => update('startMode', 'now', ['opensAt', 'closesAt'])}
                      className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                    />
                    <span className="text-sm font-semibold text-ink-teal">Start now</span>
                  </label>

                  <label className={cardLabel(form.startMode === 'later')}>
                    <input
                      type="radio"
                      name="poll-start"
                      checked={form.startMode === 'later'}
                      onChange={() => update('startMode', 'later', ['opensAt', 'closesAt'])}
                      className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                    />
                    <span className="text-sm font-semibold text-ink-teal">Start later</span>
                  </label>
                </div>

                {form.startMode === 'later' && (
                  <div className="mt-3">
                    <label htmlFor="poll-opens" className="text-xs font-semibold text-ink-teal">
                      Opens at
                    </label>
                    <input
                      id="poll-opens"
                      type="datetime-local"
                      value={form.opensAt}
                      onChange={(event) => update('opensAt', event.target.value, ['closesAt'])}
                      aria-invalid={Boolean(errors.opensAt)}
                      className={`${inputClass} mt-1 ${errors.opensAt ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                    />
                    <FieldError id="poll-error-opens" message={errors.opensAt} />
                  </div>
                )}

                <div className="mt-3">
                  <label htmlFor="poll-closes" className="text-xs font-semibold text-ink-teal">
                    Closes at
                  </label>
                  <input
                    id="poll-closes"
                    type="datetime-local"
                    value={form.closesAt}
                    onChange={(event) => update('closesAt', event.target.value)}
                    aria-invalid={Boolean(errors.closesAt)}
                    className={`${inputClass} mt-1 ${errors.closesAt ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
                  />
                  <FieldError id="poll-error-closes" message={errors.closesAt} />

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-text-muted">Close after:</span>
                    {CLOSE_PRESETS.map((preset) => (
                      <button key={preset.label} type="button" onClick={() => setCloseIn(preset.ms)} className={chipButton}>
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </fieldset>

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
                <button type="button" onClick={() => navigate('/polls')} disabled={submitting} className={secondaryButton}>
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className={primaryButton}>
                  {submitting ? (
                    <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Send size={16} aria-hidden="true" />
                  )}
                  {submitting ? 'Creating...' : 'Create poll'}
                </button>
              </div>
            </form>

            {/* The preview stays in view while the form scrolls on a wide screen */}
            <div className="lg:col-span-2">
              <div className="lg:sticky lg:top-24">
                <PollPreview preview={preview} />
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}