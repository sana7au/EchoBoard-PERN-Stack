import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { requireAuth, requireStaff } from '../middleware/auth.js'
import { cleanText } from '../utils/mask.js'

const router = Router()

// Creating a poll needs a signed-in moderator or admin. Students and guests are refused (FR23).
const staffOnly = [requireAuth, requireStaff]

// ---------------------------------------------------------------
// Rules
// ---------------------------------------------------------------
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const POLL_TYPES = ['single', 'multiple']
const TARGET_TYPES = ['campus', 'department', 'course', 'facility']
const LIST_STATUSES = ['open', 'upcoming', 'closed']

const MIN_OPTIONS = 2
const MAX_OPTIONS = 6

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const MIN_OPEN_TIME = MINUTE // a poll must stay open at least 1 minute
const MAX_OPEN_TIME = 365 * DAY // and at most one year
const START_SLACK = MINUTE // a start time up to 1 minute in the past counts as "now"

// A full date and time with a zone, for example 2026-12-01T09:00:00Z or 2026-12-01T14:00:00+05:00
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/

// CS-332, cs332 and CS 332 all become CS-332
const COURSE_PATTERN = /^([A-Za-z]{2,5})[- ]?(\d{2,4}[A-Za-z]?)$/

const createSchema = z.object({
  question: z.string().min(5).max(200),
  pollType: z.enum(POLL_TYPES).default('single'),
  options: z.array(z.string().min(1).max(100)).min(MIN_OPTIONS).max(MAX_OPTIONS),
  targetType: z.enum(TARGET_TYPES).default('campus'),
  targetId: z.string().max(100).nullish(),
  showLive: z.boolean().default(true),
  opensAt: z.string().regex(ISO_PATTERN).nullish(),
  closesAt: z.string().regex(ISO_PATTERN)
})

const listSchema = z.object({
  status: z.enum(LIST_STATUSES).default('open'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const FIELD_MESSAGES = {
  question: 'The question must be 5 to 200 characters.',
  pollType: 'Poll type must be single or multiple.',
  options: 'A poll needs 2 to 6 options, each 1 to 100 characters.',
  targetType: 'Target must be campus, department, course or facility.',
  targetId: 'Choose a valid target for this poll.',
  showLive: 'Show live must be true or false.',
  opensAt: 'Start time must be a date and time with a zone, such as 2026-12-01T09:00:00Z.',
  closesAt: 'Closing time must be a date and time with a zone, such as 2026-12-01T17:00:00Z.',
  status: 'Status must be open, upcoming or closed.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.'
}

function fail(field, message) {
  return new AppError(400, 'VALIDATION_ERROR', message || FIELD_MESSAGES[field] || 'Invalid request.', { field })
}

// Validates with zod and turns the first problem into the standard error shape
function validate(schema, raw) {
  const result = schema.safeParse(raw)

  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path[0]
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      FIELD_MESSAGES[field] || issue.message || 'Invalid request.',
      field ? { field } : {}
    )
  }

  return result.data
}

// Strips HTML from the question and the options before validating. Fields that are not in the schema are ignored.
function parseCreateBody(body) {
  const raw = { ...(body && typeof body === 'object' ? body : {}) }

  if (typeof raw.question === 'string') raw.question = cleanText(raw.question)

  if (Array.isArray(raw.options)) {
    raw.options = raw.options.map((option) => (typeof option === 'string' ? cleanText(option) : option))
  }

  if (typeof raw.targetId === 'string') raw.targetId = raw.targetId.trim()

  return validate(createSchema, raw)
}

function assertPollId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }
}

// ---------------------------------------------------------------
// Reading polls
// The status is worked out from the dates every time, so it is right even in the minute before the
// cron job runs. Staff ids (created_by) are never sent to the client.
// ---------------------------------------------------------------
const POLL_SELECT = `
  SELECT p.id, p.question, p.poll_type, p.target_type, p.target_id, p.show_live, p.opens_at, p.closes_at,
         CASE WHEN p.status = 'closed' OR p.closes_at <= NOW() THEN 'closed'
              WHEN p.opens_at > NOW() THEN 'upcoming'
              ELSE 'open' END AS effective_status,
         CASE p.target_type
           WHEN 'department' THEN COALESCE(d.name, 'Removed department')
           WHEN 'facility' THEN COALESCE(b.name, 'Removed building')
           WHEN 'course' THEN p.target_id
           ELSE 'Whole campus'
         END AS target_label,
         (SELECT COUNT(*)::int FROM poll_options o WHERE o.poll_id = p.id) AS option_count,
         v.vote_count
  FROM polls p
  LEFT JOIN departments d ON p.target_type = 'department' AND d.id::text = p.target_id
  LEFT JOIN buildings b ON p.target_type = 'facility' AND b.id::text = p.target_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS vote_count FROM poll_votes pv WHERE pv.poll_id = p.id
  ) v ON TRUE`

function formatPoll(row, options) {
  const closed = row.effective_status === 'closed'

  const poll = {
    id: row.id,
    question: row.question,
    type: row.poll_type,
    target: { type: row.target_type, id: row.target_id, label: row.target_label },
    showLive: row.show_live,
    status: row.effective_status,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    optionCount: row.option_count,
    // A poll that hides its results gives away no numbers (not even the voter count) until it closes
    voteCount: row.show_live || closed ? row.vote_count : null
  }

  if (options) {
    poll.options = options.map((option) => ({ id: option.id, text: option.option_text, position: option.position }))
  }

  return poll
}

async function loadPoll(db, pollId) {
  const result = await db.query(`${POLL_SELECT} WHERE p.id = $1`, [pollId])

  if (result.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }

  const options = await db.query(
    `SELECT id, option_text, position FROM poll_options WHERE poll_id = $1 ORDER BY position ASC`,
    [pollId]
  )

  return formatPoll(result.rows[0], options.rows)
}

// ---------------------------------------------------------------
// GET /api/polls?status=open|upcoming|closed&limit=20&offset=0   (public)
// open: closing soonest first. upcoming: starting soonest first. closed: closed most recently first.
// ---------------------------------------------------------------
const ORDER_BY = {
  open: 'closes_at ASC, id ASC',
  upcoming: 'opens_at ASC, id ASC',
  closed: 'closes_at DESC, id DESC'
}

router.get('/', async (req, res) => {
  const query = validate(listSchema, { ...req.query })

  const result = await pool.query(
    `WITH poll_view AS (${POLL_SELECT})
     SELECT *, COUNT(*) OVER()::int AS total
     FROM poll_view
     WHERE effective_status = $1
     ORDER BY ${ORDER_BY[query.status]}
     LIMIT $2 OFFSET $3`,
    [query.status, query.limit, query.offset]
  )

  const total = result.rows.length > 0 ? result.rows[0].total : 0

  return res.json({
    polls: result.rows.map((row) => formatPoll(row)),
    total,
    hasMore: query.offset + result.rows.length < total,
    serverTime: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// GET /api/polls/targets   (staff only)
// The departments and buildings a staff member can pick as the target of a new poll (used by H17).
// Registered ABOVE GET /:id, otherwise Express would read "targets" as an id.
// ---------------------------------------------------------------
router.get('/targets', staffOnly, async (req, res) => {
  const [departments, buildings] = await Promise.all([
    pool.query('SELECT id, code, name FROM departments ORDER BY name ASC'),
    pool.query('SELECT id, code, name FROM buildings ORDER BY name ASC')
  ])

  return res.json({ departments: departments.rows, buildings: buildings.rows })
})

// ---------------------------------------------------------------
// GET /api/polls/:id   (public). The poll and its options. Results come in H14 and H15.
// ---------------------------------------------------------------
router.get('/:id', async (req, res) => {
  assertPollId(req.params.id)

  const poll = await loadPoll(pool, req.params.id)

  return res.json({ poll, serverTime: new Date().toISOString() })
})

// ---------------------------------------------------------------
// POST /api/polls   (staff only, FR23)
// Body: question, pollType (single | multiple), options (2 to 6), targetType, targetId,
//       showLive (default true), opensAt (optional, default now), closesAt
// ---------------------------------------------------------------

// The target must really exist. A course is just a code, a campus poll has no id.
async function resolveTargetId(db, targetType, rawId) {
  if (targetType === 'campus') {
    return null
  }

  if (!rawId) {
    throw fail('targetId', `Choose a ${targetType} for this poll.`)
  }

  if (targetType === 'course') {
    const match = COURSE_PATTERN.exec(rawId)

    if (!match) {
      throw fail('targetId', 'A course code looks like CS-332.')
    }

    return `${match[1].toUpperCase()}-${match[2].toUpperCase()}`
  }

  if (!UUID_PATTERN.test(rawId)) {
    throw fail('targetId')
  }

  // The table name comes from a fixed list, never from the request
  const table = targetType === 'department' ? 'departments' : 'buildings'
  const found = await db.query(`SELECT id FROM ${table} WHERE id = $1`, [rawId])

  if (found.rowCount === 0) {
    throw fail('targetId', `That ${targetType} does not exist.`)
  }

  return found.rows[0].id
}

router.post('/', staffOnly, async (req, res) => {
  const data = parseCreateBody(req.body)

  // Every option must be different, ignoring capital letters
  const seen = new Set()

  for (const option of data.options) {
    const key = option.toLowerCase()

    if (seen.has(key)) {
      throw fail('options', 'Each option must be different.')
    }

    seen.add(key)
  }

  // Dates
  const now = Date.now()
  const closesMs = Date.parse(data.closesAt)
  const requestedOpensMs = data.opensAt ? Date.parse(data.opensAt) : null

  if (Number.isNaN(closesMs)) throw fail('closesAt')
  if (requestedOpensMs !== null && Number.isNaN(requestedOpensMs)) throw fail('opensAt')

  if (requestedOpensMs !== null && requestedOpensMs < now - START_SLACK) {
    throw fail('opensAt', 'The start time cannot be in the past.')
  }

  // Starting now (no start time, or one that is only just in the past) is stored as the database's own "now"
  const startsLater = requestedOpensMs !== null && requestedOpensMs > now
  const effectiveOpensMs = startsLater ? requestedOpensMs : now

  if (closesMs < effectiveOpensMs + MIN_OPEN_TIME) {
    throw fail('closesAt', 'The poll must stay open for at least 1 minute after it starts.')
  }

  if (closesMs > now + MAX_OPEN_TIME) {
    throw fail('closesAt', 'A poll can stay open for one year at most.')
  }

  const client = await pool.connect()
  let pollId

  try {
    await client.query('BEGIN')

    const targetId = await resolveTargetId(client, data.targetType, data.targetId)

    const inserted = await client.query(
      `INSERT INTO polls
         (question, poll_type, target_type, target_id, show_live, status, opens_at, closes_at, created_by)
       VALUES
         ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()), $8::timestamptz, $9)
       RETURNING id`,
      [
        data.question,
        data.pollType,
        data.targetType,
        targetId,
        data.showLive,
        startsLater ? 'upcoming' : 'open',
        startsLater ? new Date(requestedOpensMs) : null,
        new Date(closesMs),
        req.user.id
      ]
    )

    pollId = inserted.rows[0].id

    // The options keep the order they were sent in (position 0, 1, 2 ...)
    await client.query(
      `INSERT INTO poll_options (poll_id, option_text, position)
       SELECT $1, t.text, (t.pos - 1)::smallint
       FROM unnest($2::text[]) WITH ORDINALITY AS t(text, pos)`,
      [pollId, data.options]
    )

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  const poll = await loadPoll(pool, pollId)

  return res.status(201).json({ message: 'Poll created.', poll })
})

export default router