// Rules and helpers for the create-poll form (H17). The limits match POST /api/polls, which checks them again.

export const LIMITS = {
  questionMin: 5,
  questionMax: 200,
  optionMax: 100,
  optionsMin: 2,
  optionsMax: 6,
  minOpenMs: 60 * 1000, // a poll must stay open at least 1 minute
  maxOpenMs: 365 * 24 * 60 * 60 * 1000, // and at most one year
  startSlackMs: 60 * 1000 // a start time up to 1 minute in the past counts as "now"
}

export const TARGET_TYPES = [
  { value: 'campus', label: 'Whole campus' },
  { value: 'department', label: 'A department' },
  { value: 'course', label: 'A course' },
  { value: 'facility', label: 'A facility (building)' }
]

export const CLOSE_PRESETS = [
  { label: '1 hour', ms: 60 * 60 * 1000 },
  { label: '1 day', ms: 24 * 60 * 60 * 1000 },
  { label: '3 days', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: '1 week', ms: 7 * 24 * 60 * 60 * 1000 }
]

// The element to focus for each field when there is a problem
export const FIELD_FOCUS_ID = {
  question: 'poll-question',
  pollType: 'poll-type-single',
  options: 'poll-option-0',
  targetType: 'poll-target-type',
  targetId: 'poll-target',
  showLive: 'poll-visibility-live',
  opensAt: 'poll-opens',
  closesAt: 'poll-closes'
}

// CS-332, cs332 and CS 332 are all accepted (the server turns them into CS-332)
const COURSE_PATTERN = /^[A-Za-z]{2,5}[- ]?\d{2,4}[A-Za-z]?$/

const pad = (value) => String(value).padStart(2, '0')

// A date in the format a datetime-local input wants (local time, no zone), for example 2026-12-01T09:00
export function toLocalInput(ms) {
  const date = new Date(ms)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// A datetime-local value as an ISO string with a zone, or '' when it is empty or not a real date
export function toIso(localValue) {
  const ms = Date.parse(localValue)

  return Number.isNaN(ms) ? '' : new Date(ms).toISOString()
}

export function makeEmptyForm(now = Date.now()) {
  return {
    question: '',
    pollType: 'single',
    options: ['', ''],
    targetType: 'campus',
    targetId: '',
    showLive: true,
    startMode: 'now', // 'now' | 'later'
    opensAt: toLocalInput(now + 60 * 60 * 1000),
    closesAt: toLocalInput(now + 24 * 60 * 60 * 1000)
  }
}

// The options that are really filled in (blank rows are ignored)
export function cleanOptions(options) {
  return options.map((option) => option.trim()).filter(Boolean)
}

// Returns an object of { field: message }. Empty means the form is fine.
// The key order is the order of the form, so the first key is the first field to focus.
export function validatePollForm(form, now = Date.now()) {
  const errors = {}

  const question = form.question.trim()

  if (question.length < LIMITS.questionMin || question.length > LIMITS.questionMax) {
    errors.question = 'The question must be 5 to 200 characters.'
  }

  const filled = cleanOptions(form.options)

  if (filled.length < LIMITS.optionsMin) {
    errors.options = 'Add at least 2 options.'
  } else if (new Set(filled.map((option) => option.toLowerCase())).size !== filled.length) {
    errors.options = 'Each option must be different.'
  }

  if (form.targetType !== 'campus') {
    const targetId = form.targetId.trim()

    if (!targetId) {
      errors.targetId =
        form.targetType === 'course' ? 'Enter a course code, for example CS-332.' : `Choose a ${form.targetType} for this poll.`
    } else if (form.targetType === 'course' && !COURSE_PATTERN.test(targetId)) {
      errors.targetId = 'A course code looks like CS-332.'
    }
  }

  let opensMs = null

  if (form.startMode === 'later') {
    opensMs = Date.parse(form.opensAt)

    if (Number.isNaN(opensMs)) {
      errors.opensAt = 'Choose a start date and time.'
    } else if (opensMs < now - LIMITS.startSlackMs) {
      errors.opensAt = 'The start time cannot be in the past.'
    }
  }

  const closesMs = Date.parse(form.closesAt)

  if (Number.isNaN(closesMs)) {
    errors.closesAt = 'Choose a closing date and time.'
  } else if (!errors.opensAt) {
    const effectiveOpens = opensMs !== null && opensMs > now ? opensMs : now

    if (closesMs < effectiveOpens + LIMITS.minOpenMs) {
      errors.closesAt = 'The poll must stay open for at least 1 minute after it starts.'
    } else if (closesMs > now + LIMITS.maxOpenMs) {
      errors.closesAt = 'A poll can stay open for one year at most.'
    }
  }

  return errors
}

// The body for POST /api/polls
export function buildPayload(form) {
  const body = {
    question: form.question.trim(),
    pollType: form.pollType,
    options: cleanOptions(form.options),
    targetType: form.targetType,
    showLive: form.showLive,
    closesAt: toIso(form.closesAt)
  }

  if (form.targetType !== 'campus') {
    body.targetId = form.targetId.trim()
  }

  if (form.startMode === 'later') {
    body.opensAt = toIso(form.opensAt)
  }

  return body
}