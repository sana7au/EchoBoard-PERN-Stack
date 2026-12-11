import { Router } from 'express'
import { z } from 'zod'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { Building, Department, Poll, PollOption, PollVote, PollVoteOption } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { attachViewer, checkNotBanned, requireAuth, requireStaff, requireStudent } from '../middleware/auth.js'
import { voterHash } from '../utils/hmac.js'
import { cleanText } from '../utils/mask.js'
import { describePolls, effectiveStatus, loadResults, statusWhere } from '../utils/pollResults.js'
import { publishPollUpdate } from '../realtime/pollSocket.js'

const router = Router()

// Creating a poll needs a signed-in moderator or admin. Students and guests are refused (FR23).
const staffOnly = [requireAuth, requireStaff]

// Voting needs a student, moderator or admin account that is not banned (FR24).
// Guests only look. checkNotBanned also refuses a banned pseudonym.
const voterGuards = [requireAuth, requireStudent, checkNotBanned]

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

const voteSchema = z.object({
  optionIds: z.array(z.string().regex(UUID_PATTERN)).min(1).max(MAX_OPTIONS)
})

const FIELD_MESSAGES = {
  optionIds: 'Choose at least one option of this poll.',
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

function parseVoteBody(body) {
  return validate(voteSchema, { ...(body && typeof body === 'object' ? body : {}) })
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
const POLL_COLUMNS = [
  'id', 'question', 'poll_type', 'target_type', 'target_id', 'show_live', 'status', 'opens_at', 'closes_at'
]

function formatPoll(row, options, hasVoted = false) {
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
    // True only for the signed-in person's own vote (worked out from their per-poll voter hash)
    hasVoted,
    // A poll that hides its results gives away no numbers (not even the voter count) until it closes
    voteCount: row.show_live || closed ? row.vote_count : null
  }

  if (options) {
    poll.options = options.map((option) => ({ id: option.id, text: option.option_text, position: option.position }))
  }

  return poll
}

// Which of these polls has the signed-in person voted in? The per-poll voter hash is worked out here,
// so the database is only asked about hashes, never about a user.
async function findVotedPolls(pollIds, viewer) {
  if (!viewer || pollIds.length === 0) {
    return new Set()
  }

  const found = await PollVote.findAll({
    attributes: ['poll_id'],
    where: { [Op.or]: pollIds.map((pollId) => ({ poll_id: pollId, voter_hash: voterHash(pollId, viewer.userId) })) },
    raw: true
  })

  return new Set(found.map((row) => row.poll_id))
}

async function loadPoll(pollId, viewer = null) {
  const found = await Poll.findByPk(pollId, { attributes: POLL_COLUMNS, raw: true })

  if (!found) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }

  const [described] = await describePolls([found])

  const options = await PollOption.findAll({
    attributes: ['id', 'option_text', 'position'],
    where: { poll_id: pollId },
    order: [['position', 'ASC']],
    raw: true
  })

  const voted = await findVotedPolls([pollId], viewer)
  const poll = formatPoll(described, options, voted.has(pollId))

  // The person's own choice, so the vote panel can show what they picked. Nobody else can see it.
  if (poll.hasVoted) {
    const mine = await PollVoteOption.findAll({
      attributes: ['option_id'],
      include: [
        {
          model: PollVote,
          as: 'vote',
          attributes: [],
          required: true,
          where: { poll_id: pollId, voter_hash: voterHash(pollId, viewer.userId) }
        }
      ],
      raw: true
    })

    poll.myOptionIds = mine.map((row) => row.option_id)
  }

  return poll
}

// ---------------------------------------------------------------
// GET /api/polls?status=open|upcoming|closed&limit=20&offset=0   (public)
// open: closing soonest first. upcoming: starting soonest first. closed: closed most recently first.
// ---------------------------------------------------------------
const ORDER_BY = {
  open: [['closes_at', 'ASC'], ['id', 'ASC']],
  upcoming: [['opens_at', 'ASC'], ['id', 'ASC']],
  closed: [['closes_at', 'DESC'], ['id', 'DESC']]
}

router.get('/', attachViewer, async (req, res) => {
  const query = validate(listSchema, { ...req.query })
  const where = statusWhere(query.status)

  const [total, found] = await Promise.all([
    Poll.count({ where }),
    Poll.findAll({
      attributes: POLL_COLUMNS,
      where,
      order: ORDER_BY[query.status],
      limit: query.limit,
      offset: query.offset,
      raw: true
    })
  ])

  const rows = await describePolls(found)
  const voted = await findVotedPolls(
    rows.map((row) => row.id),
    req.viewer
  )

  return res.json({
    polls: rows.map((row) => formatPoll(row, undefined, voted.has(row.id))),
    total,
    hasMore: query.offset + rows.length < total,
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
    Department.findAll({ attributes: ['id', 'code', 'name'], order: [['name', 'ASC']], raw: true }),
    Building.findAll({ attributes: ['id', 'code', 'name'], order: [['name', 'ASC']], raw: true })
  ])

  return res.json({ departments, buildings })
})

// ---------------------------------------------------------------
// GET /api/polls/:id   (public). The poll and its options. The numbers come from the results route.
// ---------------------------------------------------------------
router.get('/:id', attachViewer, async (req, res) => {
  assertPollId(req.params.id)

  const poll = await loadPoll(req.params.id, req.viewer)

  return res.json({ poll, serverTime: new Date().toISOString() })
})

// ---------------------------------------------------------------
// POST /api/polls   (staff only, FR23)
// Body: question, pollType (single | multiple), options (2 to 6), targetType, targetId,
//       showLive (default true), opensAt (optional, default now), closesAt
// ---------------------------------------------------------------

// The target must really exist. A course is just a code, a campus poll has no id.
async function resolveTargetId(targetType, rawId, transaction) {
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

  // The model comes from a fixed choice, never from the request
  const Model = targetType === 'department' ? Department : Building
  const found = await Model.findByPk(rawId, { attributes: ['id'], raw: true, transaction })

  if (!found) {
    throw fail('targetId', `That ${targetType} does not exist.`)
  }

  return found.id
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

  // Starting now (no start time, or one that is only just in the past) is stored as "now"
  const startsLater = requestedOpensMs !== null && requestedOpensMs > now
  const effectiveOpensMs = startsLater ? requestedOpensMs : now

  if (closesMs < effectiveOpensMs + MIN_OPEN_TIME) {
    throw fail('closesAt', 'The poll must stay open for at least 1 minute after it starts.')
  }

  if (closesMs > now + MAX_OPEN_TIME) {
    throw fail('closesAt', 'A poll can stay open for one year at most.')
  }

  // The poll and its options are saved together, or not at all
  const pollId = await sequelize.transaction(async (transaction) => {
    const targetId = await resolveTargetId(data.targetType, data.targetId, transaction)

    const created = await Poll.create(
      {
        question: data.question,
        poll_type: data.pollType,
        target_type: data.targetType,
        target_id: targetId,
        show_live: data.showLive,
        status: startsLater ? 'upcoming' : 'open',
        opens_at: new Date(effectiveOpensMs),
        closes_at: new Date(closesMs),
        created_by: req.user.id
      },
      { transaction }
    )

    // The options keep the order they were sent in (position 0, 1, 2 ...)
    await PollOption.bulkCreate(
      data.options.map((text, position) => ({ poll_id: created.id, option_text: text, position })),
      { transaction }
    )

    return created.id
  })

  const poll = await loadPoll(pollId)

  return res.status(201).json({ message: 'Poll created.', poll })
})

// ---------------------------------------------------------------
// GET /api/polls/:id/results   (public)
// ---------------------------------------------------------------
router.get('/:id/results', async (req, res) => {
  assertPollId(req.params.id)

  const results = await loadResults(req.params.id)

  return res.json({ results })
})

// ---------------------------------------------------------------
// POST /api/polls/:id/vote   (FR24)
// Body: { optionIds: ["<option id>", ...] }  one id for a single choice poll, one or more for multiple choice.
//
// One vote per person per poll, and nobody can link a vote to a person:
//   - voter_hash is an HMAC of the poll id and the user id, so it is different in every poll
//   - the vote and its chosen options are written in ONE transaction (both are saved or neither is)
//   - the unique index (poll_id, voter_hash) blocks a second vote, even from two requests at the same
//     moment: the second one waits for the first, finds the vote already there and is told so
// ---------------------------------------------------------------
router.post('/:id/vote', voterGuards, async (req, res) => {
  assertPollId(req.params.id)

  const data = parseVoteBody(req.body)

  if (new Set(data.optionIds).size !== data.optionIds.length) {
    throw fail('optionIds', 'Each option can only be chosen once.')
  }

  const pollId = await sequelize.transaction(async (transaction) => {
    const poll = await Poll.findByPk(req.params.id, {
      attributes: ['id', 'poll_type', 'status', 'opens_at', 'closes_at'],
      raw: true,
      transaction
    })

    if (!poll) {
      throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
    }

    const status = effectiveStatus(poll)

    if (status === 'upcoming') {
      throw new AppError(409, 'POLL_NOT_STARTED', 'This poll has not started yet.')
    }

    if (status === 'closed') {
      throw new AppError(409, 'POLL_CLOSED', 'This poll is closed, so votes are no longer counted.')
    }

    if (poll.poll_type === 'single' && data.optionIds.length !== 1) {
      throw fail('optionIds', 'This poll allows one choice. Pick exactly one option.')
    }

    // Every chosen option must belong to THIS poll
    const validCount = await PollOption.count({
      where: { poll_id: poll.id, id: { [Op.in]: data.optionIds } },
      transaction
    })

    if (validCount !== data.optionIds.length) {
      throw fail('optionIds', 'One of the chosen options does not belong to this poll.')
    }

    // The vote itself. The unique index (poll_id, voter_hash) refuses a second vote from the same person,
    // even from two requests at the same moment: the second one waits for the first, then is told so.
    let vote

    try {
      vote = await PollVote.create(
        {
          poll_id: poll.id,
          voter_hash: voterHash(poll.id, req.user.id),
          voter_department_id: req.user.department_id
        },
        { transaction }
      )
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        throw new AppError(
          409,
          'ALREADY_VOTED',
          'You have already voted in this poll. Each person can vote only once.',
          { hasVoted: true }
        )
      }

      throw error
    }

    // The chosen option(s), in the same transaction as the vote
    await PollVoteOption.bulkCreate(
      data.optionIds.map((optionId) => ({ vote_id: vote.id, option_id: optionId })),
      { transaction }
    )

    return poll.id
  })

  // Tell everyone watching this poll (Socket.io). At most one update per second per poll, however many votes arrive.
  publishPollUpdate(pollId)

  // The answer already includes the results when they are visible, so the page can update at once.
  const results = await loadResults(pollId)

  return res.status(201).json({
    message: 'Your vote was counted.',
    voted: true,
    results: results.visible ? results : null
  })
})

export default router