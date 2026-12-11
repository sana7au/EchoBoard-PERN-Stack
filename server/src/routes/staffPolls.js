import { Router } from 'express'
import { z } from 'zod'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { Poll, PollVote } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { requireAuth, requireStaff } from '../middleware/auth.js'
import { writeAudit } from '../utils/audit.js'
import { describePolls, statusWhere } from '../utils/pollResults.js'
import { publishPollUpdate } from '../realtime/pollSocket.js'

const router = Router()

// Moderators and admins only. Every route below needs a signed-in staff account.
router.use(requireAuth, requireStaff)

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const listSchema = z.object({
  status: z.enum(['all', 'open', 'upcoming', 'closed']).default('all'),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const FIELD_MESSAGES = {
  status: 'Status must be all, open, upcoming or closed.',
  q: 'Search text must be 100 characters or fewer.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.'
}

function validate(schema, raw) {
  const result = schema.safeParse(raw)

  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path[0]
    throw new AppError(400, 'VALIDATION_ERROR', FIELD_MESSAGES[field] || issue.message || 'Invalid request.', field ? { field } : {})
  }

  return result.data
}

function assertPollId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }
}

// A search for 50% must not act as a wildcard
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&')
}

// The same poll fields the public list sends. Staff also always see the voter count (never the option results),
// so a poll that hides its results can still be managed. created_by is never sent.
const POLL_COLUMNS = [
  'id', 'question', 'poll_type', 'target_type', 'target_id', 'show_live', 'status', 'opens_at', 'closes_at', 'created_at'
]

function formatRow(row) {
  return {
    id: row.id,
    question: row.question,
    type: row.poll_type,
    target: { type: row.target_type, label: row.target_label },
    showLive: row.show_live,
    status: row.effective_status,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    createdAt: row.created_at,
    optionCount: row.option_count,
    voteCount: row.vote_count
  }
}

// ---------------------------------------------------------------
// GET /api/staff/polls?status=all|open|upcoming|closed&q=&limit=20&offset=0
// Every poll, newest first, plus how many polls each tab holds.
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const query = validate(listSchema, { ...req.query })

  const conditions = []

  if (query.status !== 'all') conditions.push(statusWhere(query.status))
  if (query.q) conditions.push({ question: { [Op.iLike]: `%${escapeLike(query.q)}%` } })

  const where = conditions.length > 0 ? { [Op.and]: conditions } : {}

  const [total, found, open, upcoming, closed] = await Promise.all([
    Poll.count({ where }),
    Poll.findAll({
      attributes: POLL_COLUMNS,
      where,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: query.limit,
      offset: query.offset,
      raw: true
    }),
    Poll.count({ where: statusWhere('open') }),
    Poll.count({ where: statusWhere('upcoming') }),
    Poll.count({ where: statusWhere('closed') })
  ])

  const rows = await describePolls(found)

  return res.json({
    polls: rows.map(formatRow),
    total,
    hasMore: query.offset + rows.length < total,
    counts: { open, upcoming, closed, all: open + upcoming + closed },
    serverTime: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// PATCH /api/staff/polls/:id/close
// Closes an open poll right now. A poll that hid its results shows them from this moment.
// The status change and the audit row are saved together or not at all.
// ---------------------------------------------------------------
router.patch('/:id/close', async (req, res) => {
  assertPollId(req.params.id)

  const poll = await sequelize.transaction(async (transaction) => {
    // The row is locked, so two staff members closing the same poll cannot both succeed
    const found = await Poll.findByPk(req.params.id, {
      attributes: ['id', 'question', 'status', 'opens_at', 'closes_at'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    if (!found) {
      throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
    }

    const now = Date.now()

    if (new Date(found.opens_at).getTime() > now) {
      throw new AppError(
        409,
        'POLL_NOT_STARTED',
        'This poll has not started yet. Delete it if you do not want it to open.'
      )
    }

    if (found.status === 'closed' || new Date(found.closes_at).getTime() <= now) {
      throw new AppError(409, 'POLL_ALREADY_CLOSED', 'This poll is already closed.')
    }

    // closes_at moves to "now" so the dates agree with the status (closing must stay after opening)
    const closesAt = new Date(Math.max(now, new Date(found.opens_at).getTime() + 1))

    await found.update({ status: 'closed', closes_at: closesAt }, { transaction })

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'close_poll',
      entityType: 'poll',
      entityId: found.id,
      details: { title: found.question }
    })

    return { id: found.id }
  })

  // Everyone watching the poll gets the final numbers
  publishPollUpdate(poll.id)

  return res.json({ message: 'Poll closed. The final results are now public.', poll: { id: poll.id, status: 'closed' } })
})

// ---------------------------------------------------------------
// DELETE /api/staff/polls/:id
// A poll nobody voted in can be deleted by any staff member (a mistake, or an upcoming poll that is not wanted).
// A poll that already has votes can only be deleted by an admin. Options and votes go with it.
// ---------------------------------------------------------------
router.delete('/:id', async (req, res) => {
  assertPollId(req.params.id)

  await sequelize.transaction(async (transaction) => {
    // Locked: a vote cannot sneak in between the check and the delete
    const poll = await Poll.findByPk(req.params.id, {
      attributes: ['id', 'question'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    if (!poll) {
      throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
    }

    const voteCount = await PollVote.count({ where: { poll_id: poll.id }, transaction })

    if (voteCount > 0 && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'Only admins can delete a poll that already has votes.')
    }

    // Options and votes go with the poll (ON DELETE CASCADE)
    await Poll.destroy({ where: { id: poll.id }, transaction })

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'delete_poll',
      entityType: 'poll',
      entityId: poll.id,
      details: { title: poll.question, voters: voteCount }
    })
  })

  return res.json({ message: 'Poll deleted.' })
})

export default router