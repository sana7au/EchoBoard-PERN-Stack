import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { classifyEmail } from '../utils/emailRules.js'
import { cleanText } from '../utils/mask.js'
import { writeAudit } from '../utils/audit.js'
import { readDate } from '../utils/mapFilters.js'
import config from '../config/env.js'
import { parseAnalyticsFilters, postFilter } from '../utils/analytics.js'
import { toCsv } from '../utils/csv.js'


const router = Router()

// Users, roles and the audit log are for admins only (plan Section 2.5).
// The role is read from the database again on every request. The guard sits on each route (not on the whole
// router), so every other /api/staff route still reaches the staff router untouched.
const adminGuards = [requireAuth, requireAdmin]

// ---------------------------------------------------------------
// Rules
// ---------------------------------------------------------------
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROLES = ['student', 'moderator', 'admin']
const LIST_ROLES = ['student', 'moderator', 'admin', 'guest']
const ENTITIES = ['post', 'issue', 'poll', 'user']

const usersSchema = z.object({
  q: z.string().min(2).max(100).optional(),
  role: z.enum(LIST_ROLES).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const auditSchema = z.object({
  entity: z.enum(ENTITIES).optional(),
  action: z.string().regex(/^[a-z_]{1,30}$/).optional(),
  q: z.string().min(2).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const roleSchema = z.object({
  role: z.enum(ROLES),
  note: z.string().max(200).optional()
})

const FIELD_MESSAGES = {
  q: 'Search text must be 2 to 100 characters.',
  role: 'Role must be student, moderator or admin.',
  entity: 'Entity must be post, issue, poll or user.',
  action: 'Action must be lowercase letters and underscores, up to 30 characters.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.',
  note: 'The note must be 200 characters or fewer.'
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

// Empty values (for example ?q=&role=) are treated as "not set"
function parseQuery(schema, query) {
  const raw = {}

  for (const [key, value] of Object.entries(query || {})) {
    const text = typeof value === 'string' ? (key === 'q' ? cleanText(value) : value.trim()) : value
    if (text !== '') raw[key] = text
  }

  return validate(schema, raw)
}

// Escape LIKE wildcards so a search for a_b or 50% is treated as plain text
const likePattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`

const article = (role) => (role === 'admin' ? 'an admin' : `a ${role}`)

function assertUserId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'User not found.')
  }
}

// ---------------------------------------------------------------
// What an admin may do with one account. The page uses this, so the rules live in one place.
// ---------------------------------------------------------------
function changeRule(row, viewerId) {
  if (row.id === viewerId) {
    return { allowed: false, why: 'You cannot change your own role. Ask another admin.', roles: [] }
  }

  if (!row.is_verified) {
    return { allowed: false, why: 'This email is not verified yet.', roles: [] }
  }

  if (row.role === 'guest' || classifyEmail(row.email).status !== 'student') {
    return {
      allowed: false,
      why: 'Only accounts with a verified university email can be students or staff.',
      roles: []
    }
  }

  return { allowed: true, why: '', roles: ROLES.filter((role) => role !== row.role) }
}

// ---------------------------------------------------------------
// GET /api/staff/users?q=&role=&limit=20&offset=0
// Staff first, then students, then guests. counts are the real totals per role (not narrowed by the filters).
// The password hash is never selected.
// ---------------------------------------------------------------
router.get('/users', adminGuards, async (req, res) => {
  const query = parseQuery(usersSchema, req.query)

  const params = []
  const add = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  const where = []

  if (query.role) where.push(`u.role = ${add(query.role)}`)
  if (query.q) where.push(`u.email ILIKE ${add(likePattern(query.q))}`)

  const limitRef = add(query.limit)
  const offsetRef = add(query.offset)

  const [result, countRows] = await Promise.all([
    pool.query(
      `SELECT u.id, u.email, u.role, u.is_verified, u.created_at, d.name AS department_name,
              COUNT(*) OVER()::int AS total
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE ${where.length > 0 ? where.join(' AND ') : 'TRUE'}
       ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'moderator' THEN 1 WHEN 'student' THEN 2 ELSE 3 END,
                u.email ASC, u.id ASC
       LIMIT ${limitRef} OFFSET ${offsetRef}`,
      params
    ),
    pool.query('SELECT role, COUNT(*)::int AS total FROM users GROUP BY role')
  ])

  const counts = { guest: 0, student: 0, moderator: 0, admin: 0 }
  for (const row of countRows.rows) counts[row.role] = row.total

  const total = result.rows.length > 0 ? result.rows[0].total : 0

  return res.json({
    users: result.rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      isVerified: row.is_verified,
      departmentName: row.department_name,
      createdAt: row.created_at,
      isYou: row.id === req.user.id,
      change: changeRule(row, req.user.id)
    })),
    total,
    hasMore: query.offset + result.rows.length < total,
    counts
  })
})

// ---------------------------------------------------------------
// PATCH /api/staff/users/:id   body: { role, note? }   (admin only)
// Promotes or demotes a verified university account. All of it happens in ONE transaction:
//   1. a lock, so two role changes never run at the same moment
//   2. the acting admin is checked again INSIDE the lock (two admins cannot demote each other at once)
//   3. the new role
//   4. an audit row (action change_user_role)
// ---------------------------------------------------------------
router.patch('/users/:id', adminGuards, async (req, res) => {
  assertUserId(req.params.id)

  const raw = { ...(req.body && typeof req.body === 'object' ? req.body : {}) }
  if (typeof raw.note === 'string') raw.note = cleanText(raw.note)

  const data = validate(roleSchema, raw)
  const note = data.note || ''

  const client = await pool.connect()
  let result

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['role-change'])

    const actor = await client.query('SELECT role FROM users WHERE id = $1', [req.user.id])

    if (actor.rowCount === 0 || actor.rows[0].role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.')
    }

    if (req.params.id === req.user.id) {
      throw new AppError(403, 'OWN_ROLE', 'You cannot change your own role. Ask another admin.')
    }

    const found = await client.query(
      'SELECT id, email, role, is_verified FROM users WHERE id = $1 FOR UPDATE',
      [req.params.id]
    )

    if (found.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'User not found.')
    }

    const target = found.rows[0]

    if (!target.is_verified) {
      throw new AppError(409, 'NOT_VERIFIED', 'This email is not verified yet.')
    }

    if (target.role === 'guest' || classifyEmail(target.email).status !== 'student') {
      throw new AppError(
        409,
        'NOT_UNIVERSITY_EMAIL',
        'Only accounts with a verified university email can be students or staff.'
      )
    }

    if (target.role === data.role) {
      throw new AppError(409, 'SAME_ROLE', `This account is already ${article(target.role)}.`, {
        currentRole: target.role
      })
    }

    await client.query('UPDATE users SET role = $2 WHERE id = $1', [target.id, data.role])

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'change_user_role',
      entityType: 'user',
      entityId: target.id,
      details: { email: target.email, from: target.role, to: data.role, note }
    })

    await client.query('COMMIT')

    result = { id: target.id, email: target.email, role: data.role, previousRole: target.role }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  return res.json({
    message: `${result.email} is now ${article(result.role)}.`,
    user: { id: result.id, email: result.email, role: result.role },
    previousRole: result.previousRole
  })
})

// ---------------------------------------------------------------
// GET /api/staff/audit?entity=&action=&q=&from=&to=&limit=20&offset=0   (admin only, FR21)
// Every staff action, newest first. q searches the staff member's email and the details text.
// actions lists every action in the log (for the filter), whatever the filters are.
// details only ever holds safe context (target, reason, counts). Any key that looks like an author or a hash
// is dropped here as well, so the log can never show who wrote a post.
// ---------------------------------------------------------------
function safeDetails(details) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return {}

  const clean = {}

  for (const [key, value] of Object.entries(details)) {
    if (/hash|author/i.test(key)) continue

    if (typeof value === 'string') clean[key] = value.slice(0, 300)
    else if (typeof value === 'number' || typeof value === 'boolean') clean[key] = value
  }

  return clean
}

router.get('/audit', adminGuards, async (req, res) => {
  const query = parseQuery(auditSchema, req.query)

  const from = readDate(req.query, 'from')
  const to = readDate(req.query, 'to')

  // Both are plain ISO dates, so comparing the text compares the dates
  if (from && to && from > to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'from must not be later than to.', { field: 'from' })
  }

  const params = []
  const add = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  const where = []

  if (query.entity) where.push(`a.entity_type = ${add(query.entity)}`)
  if (query.action) where.push(`a.action = ${add(query.action)}`)

  if (query.q) {
    const ref = add(likePattern(query.q))
    where.push(`(u.email ILIKE ${ref} OR a.details::text ILIKE ${ref})`)
  }

  if (from) where.push(`a.created_at >= ${add(from)}::date`)
  if (to) where.push(`a.created_at < (${add(to)}::date + 1)`)

  const limitRef = add(query.limit)
  const offsetRef = add(query.offset)

  const [result, actions] = await Promise.all([
    pool.query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
              u.email AS actor_email, COUNT(*) OVER()::int AS total
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       WHERE ${where.length > 0 ? where.join(' AND ') : 'TRUE'}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ${limitRef} OFFSET ${offsetRef}`,
      params
    ),
    pool.query('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC')
  ])

  const total = result.rows.length > 0 ? result.rows[0].total : 0

  return res.json({
    entries: result.rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      details: safeDetails(row.details),
      actorEmail: row.actor_email,
      createdAt: row.created_at
    })),
    total,
    hasMore: query.offset + result.rows.length < total,
    actions: actions.rows.map((row) => row.action)
  })
})


// ---------------------------------------------------------------
// GET /api/staff/export.csv?category=&sentiment=&departmentId=&from=&to=   (admin only, FR19)
// The published posts that match the filters, as a CSV file for Excel. With no dates it covers all time.
//
// No identity: there is no author, user, hash, email or id column. Only the masked text and the numbers around it.
// Small groups: a post is left out when its department and week hold fewer than MIN_GROUP_SIZE posts (under the
// same filters). That is the rule the heatmap drawer uses, so the export never shows what the drawer hides.
// The answer says how many posts were left out (X-Export-Hidden). At most EXPORT_MAX_ROWS rows, newest first.
// ---------------------------------------------------------------
const EXPORT_MAX_ROWS = 20000

const EXPORT_COLUMNS = [
  { header: 'Date posted', key: 'posted', type: 'text' },
  { header: 'Week starting (Monday)', key: 'week', type: 'text' },
  { header: 'Department', key: 'department', type: 'text' },
  { header: 'Category', key: 'category', type: 'text' },
  { header: 'Target', key: 'target', type: 'text' },
  { header: 'Building', key: 'building', type: 'text' },
  { header: 'Floor', key: 'floor', type: 'text' },
  { header: 'Room', key: 'room', type: 'text' },
  { header: 'Rating (1-5)', key: 'rating', type: 'number' },
  { header: 'Sentiment', key: 'sentiment', type: 'text' },
  { header: 'Sentiment score', key: 'score', type: 'number' },
  { header: 'Me too', key: 'meToo', type: 'number' },
  { header: 'Issue', key: 'issue', type: 'text' },
  { header: 'Issue status', key: 'issueStatus', type: 'text' },
  { header: 'Feedback', key: 'feedback', type: 'text' }
]

// open becomes Open, in_progress becomes In progress
function titleCase(text) {
  if (!text) return ''

  const words = String(text).replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

router.get('/export.csv', adminGuards, async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const post = postFilter(filters, 1)

  const minRef = `$${post.params.length + 1}`
  const limitRef = `$${post.params.length + 2}`

  // One row per matching post, with the size of its department-and-week group next to it
  const scope = `
    SELECT p.id, p.created_at, p.department_id, p.building_id, p.cluster_id, p.category, p.target, p.rating,
           p.content, p.sentiment_label, p.sentiment_score, p.floor, p.room,
           COUNT(*) OVER (PARTITION BY p.department_id, date_trunc('week', p.created_at))::int AS cell_posts
    FROM posts p
    WHERE p.status = 'published'${post.clause}`

  const [counts, found] = await Promise.all([
    pool.query(
      `WITH scope AS (${scope})
       SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE cell_posts < ${minRef}::int)::int AS hidden
       FROM scope`,
      [...post.params, config.minGroupSize]
    ),
    pool.query(
      `WITH scope AS (${scope})
       SELECT to_char(s.created_at, 'YYYY-MM-DD HH24:MI') AS posted,
              to_char(date_trunc('week', s.created_at), 'YYYY-MM-DD') AS week,
              d.name AS department, s.category, s.target, b.name AS building, s.floor, s.room, s.rating,
              s.sentiment_label, s.sentiment_score,
              (SELECT COUNT(*)::int FROM post_votes v WHERE v.post_id = s.id) AS me_too,
              c.title AS issue, c.status AS issue_status, s.content
       FROM scope s
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN buildings b ON b.id = s.building_id
       LEFT JOIN clusters c ON c.id = s.cluster_id
       WHERE s.cell_posts >= ${minRef}::int
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ${limitRef}`,
      [...post.params, config.minGroupSize, EXPORT_MAX_ROWS + 1]
    )
  ])

  // One extra row tells us whether the cap cut something off
  const truncated = found.rows.length > EXPORT_MAX_ROWS
  const rows = truncated ? found.rows.slice(0, EXPORT_MAX_ROWS) : found.rows

  const csv = toCsv(
    EXPORT_COLUMNS,
    rows.map((row) => ({
      posted: row.posted,
      week: row.week,
      department: row.department || 'Not assigned',
      category: titleCase(row.category),
      target: row.target,
      building: row.building || '',
      floor: row.floor || '',
      room: row.room || '',
      rating: row.rating,
      sentiment: titleCase(row.sentiment_label),
      score: row.sentiment_score,
      meToo: row.me_too,
      issue: row.issue || '',
      issueStatus: titleCase(row.issue_status),
      feedback: row.content
    }))
  )

  const stamp = new Date().toISOString().slice(0, 10)

  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="echoboard-feedback-${stamp}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Export-Rows', String(rows.length))
  res.setHeader('X-Export-Hidden', String(counts.rows[0].hidden))
  res.setHeader('X-Export-Truncated', String(truncated))
  res.setHeader('X-Export-Min-Group', String(config.minGroupSize))
  res.setHeader('X-Export-Limit', String(EXPORT_MAX_ROWS))

  return res.status(200).send(csv)
})
export default router