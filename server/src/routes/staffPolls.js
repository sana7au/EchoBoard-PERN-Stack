import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { requireAuth, requireStaff } from '../middleware/auth.js'
import { writeAudit } from '../utils/audit.js'
import { EFFECTIVE_STATUS } from '../utils/pollResults.js'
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
const POLL_VIEW = `
  SELECT p.id, p.question, p.poll_type, p.target_type, p.show_live, p.opens_at, p.closes_at, p.created_at,
         ${EFFECTIVE_STATUS} AS effective_status,
         CASE p.target_type
           WHEN 'department' THEN COALESCE(d.name, 'Removed department')
           WHEN 'facility' THEN COALESCE(b.name, 'Removed building')
           WHEN 'course' THEN p.target_id
           ELSE 'Whole campus'
         END AS target_label,
         (SELECT COUNT(*)::int FROM poll_options o WHERE o.poll_id = p.id) AS option_count,
         (SELECT COUNT(*)::int FROM poll_votes pv WHERE pv.poll_id = p.id) AS vote_count
  FROM polls p
  LEFT JOIN departments d ON p.target_type = 'department' AND d.id::text = p.target_id
  LEFT JOIN buildings b ON p.target_type = 'facility' AND b.id::text = p.target_id`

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

  const params = []
  const where = []

  if (query.status !== 'all') {
    params.push(query.status)
    where.push(`effective_status = $${params.length}`)
  }

  if (query.q) {
    params.push(`%${escapeLike(query.q)}%`)
    where.push(`question ILIKE $${params.length}`)
  }

  params.push(query.limit, query.offset)

  const [list, counts] = await Promise.all([
    pool.query(
      `WITH poll_view AS (${POLL_VIEW})
       SELECT *, COUNT(*) OVER()::int AS total
       FROM poll_view
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    ),
    pool.query(`SELECT ${EFFECTIVE_STATUS} AS status, COUNT(*)::int AS total FROM polls p GROUP BY 1`)
  ])

  const total = list.rows.length > 0 ? list.rows[0].total : 0
  const tabCounts = { open: 0, upcoming: 0, closed: 0 }

  for (const row of counts.rows) {
    tabCounts[row.status] = row.total
  }

  return res.json({
    polls: list.rows.map(formatRow),
    total,
    hasMore: query.offset + list.rows.length < total,
    counts: { ...tabCounts, all: tabCounts.open + tabCounts.upcoming + tabCounts.closed },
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

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // closes_at moves to "now" so the dates agree with the status (the table needs closes_at after opens_at)
    const updated = await client.query(
      `UPDATE polls
       SET status = 'closed',
           closes_at = GREATEST(NOW(), opens_at + INTERVAL '1 millisecond')
       WHERE id = $1 AND status <> 'closed' AND opens_at <= NOW() AND closes_at > NOW()
       RETURNING id, question`,
      [req.params.id]
    )

    if (updated.rowCount === 0) {
      const found = await client.query(
        `SELECT opens_at > NOW() AS not_started FROM polls WHERE id = $1`,
        [req.params.id]
      )

      if (found.rowCount === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
      }

      if (found.rows[0].not_started) {
        throw new AppError(
          409,
          'POLL_NOT_STARTED',
          'This poll has not started yet. Delete it if you do not want it to open.'
        )
      }

      throw new AppError(409, 'POLL_ALREADY_CLOSED', 'This poll is already closed.')
    }

    const poll = updated.rows[0]

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'close_poll',
      entityType: 'poll',
      entityId: poll.id,
      details: { title: poll.question }
    })

    await client.query('COMMIT')

    // Everyone watching the poll gets the final numbers
    publishPollUpdate(poll.id)

    return res.json({ message: 'Poll closed. The final results are now public.', poll: { id: poll.id, status: 'closed' } })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})

// ---------------------------------------------------------------
// DELETE /api/staff/polls/:id
// A poll nobody voted in can be deleted by any staff member (a mistake, or an upcoming poll that is not wanted).
// A poll that already has votes can only be deleted by an admin. Options and votes go with it.
// ---------------------------------------------------------------
router.delete('/:id', async (req, res) => {
  assertPollId(req.params.id)

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // FOR UPDATE: a vote cannot sneak in between the check and the delete
    const found = await client.query(
      `SELECT p.id, p.question,
              (SELECT COUNT(*)::int FROM poll_votes pv WHERE pv.poll_id = p.id) AS vote_count
       FROM polls p
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [req.params.id]
    )

    if (found.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
    }

    const poll = found.rows[0]

    if (poll.vote_count > 0 && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'Only admins can delete a poll that already has votes.')
    }

    await client.query('DELETE FROM polls WHERE id = $1', [poll.id])

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'delete_poll',
      entityType: 'poll',
      entityId: poll.id,
      details: { title: poll.question, voters: poll.vote_count }
    })

    await client.query('COMMIT')

    return res.json({ message: 'Poll deleted.' })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})

export default router