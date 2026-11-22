import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { requireAuth, requireStudent } from '../middleware/auth.js'
import { activityHash } from '../utils/hmac.js'
import { countUnread, syncNotifications } from '../utils/notify.js'

const router = Router()

// Notifications belong to students, moderators and admins. Guests have nothing to follow.
// Every route here only ever reads and writes the rows of the signed-in person, found by their activity hash.
// The hash itself is never sent to the client.
router.use(requireAuth, requireStudent)

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const listSchema = z.object({
  unread: z.enum(['0', '1']).default('0'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const FIELD_MESSAGES = {
  unread: 'Unread must be 0 or 1.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.'
}

function parseListQuery(query) {
  const raw = {}

  for (const [key, value] of Object.entries(query || {})) {
    const text = typeof value === 'string' ? value.trim() : value
    if (text !== '') raw[key] = text
  }

  const result = listSchema.safeParse(raw)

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

function formatNotification(row) {
  return {
    id: row.id,
    // 'status' or 'response', so the page can pick an icon
    kind: row.event_key.startsWith('response:') ? 'response' : 'status',
    title: row.title,
    message: row.message,
    link: row.link,
    isRead: row.is_read,
    createdAt: row.created_at
  }
}

// ---------------------------------------------------------------
// GET /api/notifications/unread-count
// What the bell asks every 30 seconds. It first creates any notifications the person has not got yet.
// ---------------------------------------------------------------
router.get('/unread-count', async (req, res) => {
  await syncNotifications(pool, req.user)

  const unreadCount = await countUnread(pool, activityHash(req.user.id))

  return res.json({ unreadCount })
})

// ---------------------------------------------------------------
// GET /api/notifications?unread=0|1&limit=20&offset=0
// Newest first. unreadCount is the real total of unread ones (not only the ones on this page).
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const query = parseListQuery(req.query)
  const recipient = activityHash(req.user.id)

  await syncNotifications(pool, req.user)

  const result = await pool.query(
    `SELECT id, event_key, title, message, link, is_read, created_at, COUNT(*) OVER()::int AS total
     FROM notifications
     WHERE recipient_hash = $1 ${query.unread === '1' ? 'AND is_read = FALSE' : ''}
     ORDER BY created_at DESC, id DESC
     LIMIT $2 OFFSET $3`,
    [recipient, query.limit, query.offset]
  )

  const total = result.rows.length > 0 ? result.rows[0].total : 0

  return res.json({
    notifications: result.rows.map(formatNotification),
    total,
    hasMore: query.offset + result.rows.length < total,
    unreadCount: await countUnread(pool, recipient)
  })
})

// ---------------------------------------------------------------
// POST /api/notifications/read-all
// Registered above /:id/read so Express never reads "read-all" as an id.
// ---------------------------------------------------------------
router.post('/read-all', async (req, res) => {
  const updated = await pool.query(
    `UPDATE notifications SET is_read = TRUE WHERE recipient_hash = $1 AND is_read = FALSE RETURNING id`,
    [activityHash(req.user.id)]
  )

  return res.json({ message: 'All notifications marked as read.', updated: updated.rowCount, unreadCount: 0 })
})

// ---------------------------------------------------------------
// PATCH /api/notifications/:id/read
// Only the owner can mark a notification. Someone else's id looks like it does not exist.
// Marking an already read notification is fine (nothing changes).
// ---------------------------------------------------------------
router.patch('/:id/read', async (req, res) => {
  if (!UUID_PATTERN.test(req.params.id)) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found.')
  }

  const recipient = activityHash(req.user.id)

  const updated = await pool.query(
    'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND recipient_hash = $2 RETURNING id',
    [req.params.id, recipient]
  )

  if (updated.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found.')
  }

  return res.json({ message: 'Marked as read.', unreadCount: await countUnread(pool, recipient) })
})

export default router