import { Router } from 'express'
import { z } from 'zod'
import { Notification } from '../db/models.js'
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
  await syncNotifications(req.user)

  const unreadCount = await countUnread(activityHash(req.user.id))

  return res.json({ unreadCount })
})

// ---------------------------------------------------------------
// GET /api/notifications?unread=0|1&limit=20&offset=0
// Newest first. unreadCount is the real total of unread ones (not only the ones on this page).
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const query = parseListQuery(req.query)
  const recipient = activityHash(req.user.id)

  await syncNotifications(req.user)

  const where = { recipient_hash: recipient }
  if (query.unread === '1') where.is_read = false

  const [total, rows] = await Promise.all([
    Notification.count({ where }),
    Notification.findAll({
      attributes: ['id', 'event_key', 'title', 'message', 'link', 'is_read', 'created_at'],
      where,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: query.limit,
      offset: query.offset,
      raw: true
    })
  ])

  return res.json({
    notifications: rows.map(formatNotification),
    total,
    hasMore: query.offset + rows.length < total,
    unreadCount: await countUnread(recipient)
  })
})

// ---------------------------------------------------------------
// POST /api/notifications/read-all
// Registered above /:id/read so Express never reads "read-all" as an id.
// ---------------------------------------------------------------
router.post('/read-all', async (req, res) => {
  const [updated] = await Notification.update(
    { is_read: true },
    { where: { recipient_hash: activityHash(req.user.id), is_read: false } }
  )

  return res.json({ message: 'All notifications marked as read.', updated, unreadCount: 0 })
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

  const [updated] = await Notification.update(
    { is_read: true },
    { where: { id: req.params.id, recipient_hash: recipient } }
  )

  if (updated === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found.')
  }

  return res.json({ message: 'Marked as read.', unreadCount: await countUnread(recipient) })
})

export default router