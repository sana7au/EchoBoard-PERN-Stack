import { Router } from 'express'
import { z } from 'zod'
import { Op, cast, col, fn, where as sqlWhere } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { AuditLog, Department, User } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { classifyEmail } from '../utils/emailRules.js'
import { cleanText } from '../utils/mask.js'
import { writeAudit } from '../utils/audit.js'
import { readDate } from '../utils/mapFilters.js'
import config from '../config/env.js'
import { parseAnalyticsFilters } from '../utils/analytics.js'
import { loadExportScope } from '../utils/exportScope.js'
import { withLock } from '../utils/mutex.js'
import { dayAfter, startOfDay, timeKey, weekKeyOf } from '../utils/weeks.js'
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
const ROLE_ORDER = ['admin', 'moderator', 'student', 'guest']

router.get('/users', adminGuards, async (req, res) => {
  const query = parseQuery(usersSchema, req.query)

  const search = query.q ? { email: { [Op.iLike]: likePattern(query.q) } } : {}

  // Staff first, then students, then guests, A to Z inside each group. The groups are read one after the other,
  // so the page (offset and limit) can start in one group and continue into the next.
  const groups = query.role ? [query.role] : ROLE_ORDER

  let skip = query.offset
  let room = query.limit
  let total = 0
  const found = []

  for (const role of groups) {
    const where = { role, ...search }
    const size = await User.count({ where })

    total += size

    if (room > 0 && skip < size) {
      const rows = await User.findAll({
        attributes: ['id', 'email', 'role', 'is_verified', 'created_at'],
        where,
        include: [{ model: Department, as: 'department', attributes: ['name'], required: false }],
        order: [['email', 'ASC'], ['id', 'ASC']],
        offset: skip,
        limit: room
      })

      found.push(...rows.map((row) => row.get({ plain: true })))
      room -= rows.length
      skip = 0
    } else {
      skip = Math.max(0, skip - size)
    }
  }

  const countRows = await User.findAll({
    attributes: ['role', [fn('COUNT', col('id')), 'total']],
    group: ['role'],
    raw: true
  })

  const counts = { guest: 0, student: 0, moderator: 0, admin: 0 }
  for (const row of countRows) counts[row.role] = Number(row.total)

  return res.json({
    users: found.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      isVerified: row.is_verified,
      departmentName: row.department ? row.department.name : null,
      createdAt: row.created_at,
      isYou: row.id === req.user.id,
      change: changeRule(row, req.user.id)
    })),
    total,
    hasMore: query.offset + found.length < total,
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

  // One role change at a time (the lock), all inside one transaction
  const result = await withLock('role-change', () =>
    sequelize.transaction(async (transaction) => {
      // The acting admin is checked again INSIDE the lock, so two admins cannot demote each other at once
      const actor = await User.findByPk(req.user.id, { attributes: ['role'], transaction })

      if (!actor || actor.role !== 'admin') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.')
      }

      if (req.params.id === req.user.id) {
        throw new AppError(403, 'OWN_ROLE', 'You cannot change your own role. Ask another admin.')
      }

      const target = await User.findByPk(req.params.id, {
        attributes: ['id', 'email', 'role', 'is_verified'],
        lock: transaction.LOCK.UPDATE,
        transaction
      })

      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.')
      }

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

      const previousRole = target.role

      await target.update({ role: data.role }, { transaction })

      await writeAudit(transaction, {
        actorId: req.user.id,
        action: 'change_user_role',
        entityType: 'user',
        entityId: target.id,
        details: { email: target.email, from: previousRole, to: data.role, note }
      })

      return { id: target.id, email: target.email, role: data.role, previousRole }
    })
  )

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

  const conditions = []

  if (query.entity) conditions.push({ entity_type: query.entity })
  if (query.action) conditions.push({ action: query.action })

  if (query.q) {
    // The staff member's email, or any word inside the details
    const pattern = likePattern(query.q)

    conditions.push({
      [Op.or]: [
        { '$actor.email$': { [Op.iLike]: pattern } },
        sqlWhere(cast(col('audit_logs.details'), 'text'), { [Op.iLike]: pattern })
      ]
    })
  }

  if (from || to) {
    const range = {}
    if (from) range[Op.gte] = startOfDay(from)
    if (to) range[Op.lt] = dayAfter(to)
    conditions.push({ created_at: range })
  }

  const where = conditions.length > 0 ? { [Op.and]: conditions } : {}
  const withActor = [{ model: User, as: 'actor', attributes: ['email'], required: false }]

  const [total, found, actions] = await Promise.all([
    AuditLog.count({ where, include: withActor }),
    AuditLog.findAll({
      attributes: ['id', 'action', 'entity_type', 'entity_id', 'details', 'created_at'],
      where,
      include: withActor,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: query.limit,
      offset: query.offset
    }),
    AuditLog.findAll({ attributes: ['action'], group: ['action'], order: [['action', 'ASC']], raw: true })
  ])

  const rows = found.map((instance) => instance.get({ plain: true }))

  return res.json({
    entries: rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      details: safeDetails(row.details),
      actorEmail: row.actor ? row.actor.email : null,
      createdAt: row.created_at
    })),
    total,
    hasMore: query.offset + rows.length < total,
    actions: actions.map((row) => row.action)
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

  // The posts and the counts, with the small-group rule already applied (utils/exportScope.js, same as the PDF)
  const scope = await loadExportScope(filters, EXPORT_MAX_ROWS)

  // One extra row tells us whether the cap cut something off
  const truncated = scope.rows.length > EXPORT_MAX_ROWS
  const rows = truncated ? scope.rows.slice(0, EXPORT_MAX_ROWS) : scope.rows

  const csv = toCsv(
    EXPORT_COLUMNS,
    rows.map((row) => ({
      posted: timeKey(new Date(row.created_at)),
      week: weekKeyOf(row.created_at),
      department: row.department ? row.department.name : 'Not assigned',
      category: titleCase(row.category),
      target: row.target,
      building: row.building ? row.building.name : '',
      floor: row.floor || '',
      room: row.room || '',
      rating: row.rating,
      sentiment: titleCase(row.sentiment_label),
      score: row.sentiment_score,
      meToo: row.upvote_count,
      issue: row.cluster ? row.cluster.title : '',
      issueStatus: titleCase(row.cluster ? row.cluster.status : ''),
      feedback: row.content
    }))
  )

  const stamp = new Date().toISOString().slice(0, 10)

  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="echoboard-feedback-${stamp}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Export-Rows', String(rows.length))
  res.setHeader('X-Export-Hidden', String(scope.hidden))
  res.setHeader('X-Export-Truncated', String(truncated))
  res.setHeader('X-Export-Min-Group', String(config.minGroupSize))
  res.setHeader('X-Export-Limit', String(EXPORT_MAX_ROWS))

  return res.status(200).send(csv)
})

export default router