import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { attachViewer, checkNotBanned, requireAdmin, requireAuth, requireStaff, requireStudent } from '../middleware/auth.js'
import { cleanText } from '../utils/mask.js'
import { writeAudit } from '../utils/audit.js'
import { makeTitle, topKeywords } from '../utils/cluster.js'
import { refreshClusterStats } from '../utils/clusterPost.js'

const router = Router()

// Merge and split are for moderators and admins (plan Section 2.5). The role is read from the database again.
const staffGuards = [requireAuth, requireStaff]

// Me too needs a student, moderator or admin account that is not banned. Guests and visitors only look.
// checkNotBanned also sets req.activityHash (never sent to the client).
const voterGuards = [requireAuth, requireStudent, checkNotBanned]

// Changing a status and posting an official response are for admins only
const adminGuards = [requireAuth, requireAdmin]

// ---------------------------------------------------------------
// Rules
// ---------------------------------------------------------------
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CATEGORIES = ['course', 'facility', 'event', 'faculty', 'other']
const LIST_STATUSES = ['all', 'active', 'open', 'acknowledged', 'in_progress', 'resolved']
const SORTS = ['recent', 'supported', 'reports', 'resolved']

const STATUS_VALUES = ['open', 'acknowledged', 'in_progress', 'resolved']

const STATUS_LABELS = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  in_progress: 'In progress',
  resolved: 'Resolved'
}

// The status workflow (FR15). An issue can never skip Acknowledged on the way forward, because the response time
// of the accountability timeline is measured to the first Acknowledged history row.
// A resolved issue can only be reopened, and a reopen needs a reason.
const TRANSITIONS = {
  open: ['acknowledged'],
  acknowledged: ['in_progress', 'resolved'],
  in_progress: ['acknowledged', 'resolved'],
  resolved: ['open']
}

const REASON_MIN = 3

// The same thresholds as the sentiment module and the map
const POSITIVE_AT = 0.2
const NEGATIVE_AT = -0.2

const DETAIL_POST_LIMIT = 50

const uuidField = z.string().regex(UUID_PATTERN)

const listSchema = z.object({
  status: z.enum(LIST_STATUSES).default('all'),
  sort: z.enum(SORTS).default('recent'),
  category: z.enum(CATEGORIES).optional(),
  buildingId: uuidField.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const mergeSchema = z.object({
  sourceId: uuidField,
  targetId: uuidField,
  note: z.string().max(200).optional()
})

const splitSchema = z.object({
  postIds: z.array(uuidField).min(1).max(100),
  note: z.string().max(200).optional() 

})

const statusSchema = z.object({
  status: z.enum(STATUS_VALUES),
  note: z.string().max(200).optional()
})

const responseSchema = z.object({
  body: z.string().min(1).max(2000)
})

const FIELD_MESSAGES = {
  status: 'Status must be all, active, open, acknowledged, in_progress or resolved.',
  sort: 'Sort must be recent, supported, reports or resolved.',
  category: 'Category must be course, facility, event, faculty or other.',
  buildingId: 'Choose a valid building.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.',
  sourceId: 'Choose the issue to merge.',
  targetId: 'Choose the issue to merge into.',
  postIds: 'Choose 1 to 100 posts to move.',
  note: 'The note must be 200 characters or fewer.'
}

const BODY_MESSAGES = {
  status: 'Status must be open, acknowledged, in_progress or resolved.',
  note: 'The note must be 200 characters or fewer.',
  body: 'The response must be 1 to 2000 characters.'
}

// Validates with zod and turns the first problem into the standard error shape
function validate(schema, raw, messages = FIELD_MESSAGES) {
  const result = schema.safeParse(raw)

  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path[0]
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      messages[field] || issue.message || 'Invalid request.',
      field ? { field } : {}
    )
  }

  return result.data
}

// Empty values (for example ?category=&status=) are treated as "not set"
function parseListQuery(query) {
  const raw = {}

  for (const [key, value] of Object.entries(query || {})) {
    const text = typeof value === 'string' ? value.trim() : value
    if (text !== '') raw[key] = text
  }

  return validate(listSchema, raw)
}

// Strips HTML from the text fields, then validates. Fields that are not in the schema are ignored.
function parseBody(schema, body, messages = FIELD_MESSAGES) {
  const raw = { ...(body && typeof body === 'object' ? body : {}) }

  for (const key of ['note', 'body']) {
    if (typeof raw[key] === 'string') raw[key] = cleanText(raw[key])
  }

  return validate(schema, raw, messages)
}

// ---------------------------------------------------------------
// Reading issues
//
// Every number is worked out from the PUBLISHED posts of the issue, every time (not from the stored columns),
// so the stats always match the posts inside it. An issue with no published post left is hidden.
// $1 is the viewer's activity hash (or NULL for a visitor): it only answers "did I say me too?".
// No author hash is read anywhere in this file.
// ---------------------------------------------------------------
const ISSUE_SELECT = `
  SELECT c.id, c.title, c.category, c.target, c.status, c.updated_at,
         c.building_id, b.name AS building_name,
         c.department_id, d.name AS department_name,
         s.reports, s.avg_sentiment, s.first_reported_at, s.last_reported_at, s.this_week, s.last_week,
         v.supporters, v.supported,
         h.acknowledged_at, h.resolved_at,
         COUNT(*) OVER()::int AS total
  FROM clusters c
  LEFT JOIN buildings b ON b.id = c.building_id
  LEFT JOIN departments d ON d.id = c.department_id
  JOIN LATERAL (
    SELECT COUNT(*)::int AS reports,
           AVG(p.sentiment_score) AS avg_sentiment,
           MIN(p.created_at) AS first_reported_at,
           MAX(p.created_at) AS last_reported_at,
           COUNT(*) FILTER (WHERE p.created_at > NOW() - INTERVAL '7 days')::int AS this_week,
           COUNT(*) FILTER (
             WHERE p.created_at <= NOW() - INTERVAL '7 days' AND p.created_at > NOW() - INTERVAL '14 days'
           )::int AS last_week
    FROM posts p
    WHERE p.cluster_id = c.id AND p.status = 'published'
  ) s ON s.reports > 0
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS supporters,
           COALESCE(BOOL_OR(cv.activity_hash = $1::text), FALSE) AS supported
    FROM cluster_votes cv
    WHERE cv.cluster_id = c.id
  ) v ON TRUE
  LEFT JOIN LATERAL (
    SELECT MIN(sh.changed_at) FILTER (WHERE sh.new_status = 'acknowledged') AS acknowledged_at,
           MAX(sh.changed_at) FILTER (WHERE sh.new_status = 'resolved') AS resolved_at
    FROM cluster_status_history sh
    WHERE sh.cluster_id = c.id
  ) h ON TRUE`

const ORDER_BY = {
  recent: 's.last_reported_at DESC, c.id DESC',
  supported: 'v.supporters DESC, s.reports DESC, c.id DESC',
  reports: 's.reports DESC, s.last_reported_at DESC, c.id DESC',
  // The Wall of fixes: the newest fix first. Issues that are not resolved have no date, so they go last.
  resolved: 'h.resolved_at DESC NULLS LAST, c.id DESC'
}

function sentimentFor(average) {
  if (average >= POSITIVE_AT) return 'positive'
  if (average <= NEGATIVE_AT) return 'negative'
  return 'neutral'
}

// This week (the last 7 days) against last week (the 7 days before)
function trendFor(thisWeek, lastWeek) {
  if (thisWeek > lastWeek) return 'up'
  if (thisWeek < lastWeek) return 'down'
  return 'flat'
}

// The accountability numbers (plan Section 7.5), worked out from the history times.
//   response time:   from the first report to the FIRST Acknowledged row
//   resolution time: from the first report to the LATEST Resolved row, only while the issue is resolved now
function timelineFor(row) {
  const first = new Date(row.first_reported_at).getTime()
  const acknowledged = row.acknowledged_at ? new Date(row.acknowledged_at).getTime() : null
  const resolved = row.status === 'resolved' && row.resolved_at ? new Date(row.resolved_at).getTime() : null

  return {
    acknowledgedAt: acknowledged === null ? null : row.acknowledged_at,
    resolvedAt: resolved === null ? null : row.resolved_at,
    responseTimeMs: acknowledged === null ? null : Math.max(0, acknowledged - first),
    resolutionTimeMs: resolved === null ? null : Math.max(0, resolved - first)
  }
}


function formatIssue(row) {
  const average = Math.round(row.avg_sentiment * 1000) / 1000

  return {
    id: row.id,
    title: row.title,
    category: row.category,
    target: row.target,
    status: row.status,
    // The statuses an admin can move this issue to (the stepper and the admin buttons use it)
    nextStatuses: TRANSITIONS[row.status] || [],
    building: row.building_id ? { id: row.building_id, name: row.building_name } : null,
    department: row.department_id ? { id: row.department_id, name: row.department_name } : null,
    stats: {
      reports: row.reports,
      avgSentiment: average,
      sentiment: sentimentFor(average),
      firstReportedAt: row.first_reported_at,
      lastReportedAt: row.last_reported_at,
      trend: trendFor(row.this_week, row.last_week),
      thisWeek: row.this_week,
      lastWeek: row.last_week
    },
    // Response time and resolution time (see timelineFor)
    timeline: timelineFor(row),
    // The me-too count of the issue. supported is true only for the signed-in viewer's own me-too.
    supporters: row.supporters,
    supported: row.supported,
    updatedAt: row.updated_at
  }
}

// ---------------------------------------------------------------
// GET /api/issues?status=&sort=&category=&buildingId=&limit=&offset=   (public)
//   status: all (default), active (not resolved), open, acknowledged, in_progress, resolved
//   sort:   recent (newest report first), supported (most me-toos), reports (most reports)
// ---------------------------------------------------------------
router.get('/', attachViewer, async (req, res) => {
  const query = parseListQuery(req.query)

  const params = [req.viewer ? req.viewer.activityHash : null]
  const add = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  const where = []

  if (query.status === 'active') where.push(`c.status <> 'resolved'`)
  else if (query.status !== 'all') where.push(`c.status = ${add(query.status)}`)

  if (query.category) where.push(`c.category = ${add(query.category)}`)
  if (query.buildingId) where.push(`c.building_id = ${add(query.buildingId)}`)

  const limitRef = add(query.limit)
  const offsetRef = add(query.offset)

  const result = await pool.query(
    `${ISSUE_SELECT}
     WHERE ${where.length > 0 ? where.join(' AND ') : 'TRUE'}
     ORDER BY ${ORDER_BY[query.sort]}
     LIMIT ${limitRef} OFFSET ${offsetRef}`,
    params
  )

  const total = result.rows.length > 0 ? result.rows[0].total : 0

  return res.json({
    issues: result.rows.map(formatIssue),
    total,
    hasMore: query.offset + result.rows.length < total,
    serverTime: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// GET /api/issues/:id   (public)
// The issue with its stats, its newest posts (masked text, no author), its status history and its official
// responses. The history and the responses are what the accountability timeline is built from (H30).
// Staff are never named: a history row only says whether a staff member made the change.
// ---------------------------------------------------------------
router.get('/:id', attachViewer, async (req, res) => {
  assertIssueId(req.params.id)

  const found = await pool.query(`${ISSUE_SELECT} WHERE c.id = $2`, [
    req.viewer ? req.viewer.activityHash : null,
    req.params.id
  ])

  if (found.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
  }

  const [posts, history, responses] = await Promise.all([
    pool.query(
      `SELECT p.id, p.category, p.target, p.rating, p.content, p.sentiment_label, p.floor, p.room,
              b.name AS building_name, p.created_at
       FROM posts p
       LEFT JOIN buildings b ON b.id = p.building_id
       WHERE p.cluster_id = $1 AND p.status = 'published'
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ${DETAIL_POST_LIMIT}`,
      [req.params.id]
    ),
    pool.query(
      `SELECT id, old_status, new_status, note, changed_at, (changed_by IS NOT NULL) AS by_staff
       FROM cluster_status_history
       WHERE cluster_id = $1
       ORDER BY changed_at ASC, id ASC`,
      [req.params.id]
    ),
    pool.query(
      `SELECT id, body, created_at
       FROM official_responses
       WHERE cluster_id = $1
       ORDER BY created_at ASC, id ASC`,
      [req.params.id]
    )
  ])

  const issue = formatIssue(found.rows[0])

  return res.json({
    issue,
    posts: posts.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      rating: row.rating,
      content: row.content,
      sentiment: row.sentiment_label,
      buildingName: row.building_name,
      floor: row.floor,
      room: row.room,
      createdAt: row.created_at
    })),
    postsShown: posts.rowCount,
    postsTotal: issue.stats.reports,
    history: history.rows.map((row) => ({
      id: row.id,
      oldStatus: row.old_status,
      newStatus: row.new_status,
      note: row.note,
      changedAt: row.changed_at,
      byStaff: row.by_staff
    })),
    responses: responses.rows.map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at })),
    serverTime: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// POST /api/issues/:id/upvote   (me too, FR12)
// One me-too per person per issue: the primary key (cluster_id, activity_hash) blocks a second one, even from
// two requests at the same moment. The person is only ever stored as the one-way activity hash.
// ---------------------------------------------------------------
router.post('/:id/upvote', voterGuards, async (req, res) => {
  assertIssueId(req.params.id)

  // The issue must exist and still have a published post (the same rule as the list)
  const issue = await pool.query(
    `SELECT c.id
     FROM clusters c
     WHERE c.id = $1
       AND EXISTS (SELECT 1 FROM posts p WHERE p.cluster_id = c.id AND p.status = 'published')`,
    [req.params.id]
  )

  if (issue.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
  }

  let inserted

  try {
    inserted = await pool.query(
      `INSERT INTO cluster_votes (cluster_id, activity_hash)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING
       RETURNING cluster_id`,
      [req.params.id, req.activityHash]
    )
  } catch (error) {
    // The issue was merged away a moment ago
    if (error.code === '23503') {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }
    throw error
  }

  const count = await pool.query('SELECT COUNT(*)::int AS supporters FROM cluster_votes WHERE cluster_id = $1', [
    req.params.id
  ])
  const supporters = count.rows[0].supporters

  if (inserted.rowCount === 0) {
    throw new AppError(409, 'ALREADY_SUPPORTED', 'You already said me too on this issue.', { supporters })
  }

  return res.status(201).json({ message: 'Me too counted.', supported: true, supporters })
})

// ---------------------------------------------------------------
// Merge and split share the same start: one transaction, the clustering lock, and row locks.
// The clustering lock is the same one the clustering engine takes (utils/clusterPost.js), so a post that is
// being grouped at this moment cannot land in an issue that is deleted in the same breath.
// ---------------------------------------------------------------
async function beginIssueWork(client) {
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['cluster-engine'])
}

// ---------------------------------------------------------------
// POST /api/issues/merge   body: { sourceId, targetId, note? }   (moderator or admin)
// Everything of the source issue moves into the target issue, then the source issue is deleted:
//   - its posts
//   - its me-toos (a person who said me too on both counts once)
//   - its official responses
// The status history of the source issue goes away with it. The target keeps its own status and history.
// A resolved issue is closed, so it can be neither merged away nor merged into.
// ---------------------------------------------------------------
router.post('/merge', staffGuards, async (req, res) => {
  const data = parseBody(mergeSchema, req.body)

  if (data.sourceId === data.targetId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose two different issues.', { field: 'targetId' })
  }

  const client = await pool.connect()
  let result

  try {
    await beginIssueWork(client)

    // Both rows are locked in id order, so two moderators merging the same pair cannot deadlock
    const locked = await client.query(
      `SELECT id, title, status
       FROM clusters
       WHERE id = ANY($1::uuid[])
       ORDER BY id
       FOR UPDATE`,
      [[data.sourceId, data.targetId]]
    )

    const source = locked.rows.find((row) => row.id === data.sourceId)
    const target = locked.rows.find((row) => row.id === data.targetId)

    if (!source || !target) {
      throw new AppError(404, 'NOT_FOUND', 'One of the issues was not found. It may have been merged already.')
    }

    if (source.status === 'resolved' || target.status === 'resolved') {
      throw new AppError(409, 'ISSUE_RESOLVED', 'A resolved issue is closed, so it cannot be merged.')
    }

    const moved = await client.query('UPDATE posts SET cluster_id = $1 WHERE cluster_id = $2 RETURNING id', [
      target.id,
      source.id
    ])

    await client.query(
      `INSERT INTO cluster_votes (cluster_id, activity_hash, created_at)
       SELECT $1, activity_hash, created_at
       FROM cluster_votes
       WHERE cluster_id = $2
       ON CONFLICT DO NOTHING`,
      [target.id, source.id]
    )

    await client.query('UPDATE official_responses SET cluster_id = $1 WHERE cluster_id = $2', [target.id, source.id])

    // The source issue's votes and history go with it (ON DELETE CASCADE). Its posts already moved out.
    await client.query('DELETE FROM clusters WHERE id = $1', [source.id])

    await refreshClusterStats(client, target.id)

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'merge_issues',
      entityType: 'issue',
      entityId: target.id,
      details: {
        sourceId: source.id,
        sourceTitle: source.title,
        targetTitle: target.title,
        movedPosts: moved.rowCount,
        note: data.note || ''
      }
    })

    await client.query('COMMIT')

    result = { issueId: target.id, movedPosts: moved.rowCount }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  return res.json({ message: `Issues merged. ${result.movedPosts} ${result.movedPosts === 1 ? 'post' : 'posts'} moved.`, ...result })
})

// ---------------------------------------------------------------
// POST /api/issues/:id/split   body: { postIds, note? }   (moderator or admin)
// The chosen posts leave this issue and become a NEW issue (status open, with its own first history row).
// At least one post must stay in the original issue. Me-toos and official responses stay with the original.
// ---------------------------------------------------------------
router.post('/:id/split', staffGuards, async (req, res) => {
  assertIssueId(req.params.id)

  const data = parseBody(splitSchema, req.body)

  if (new Set(data.postIds).size !== data.postIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Each post can only be chosen once.', { field: 'postIds' })
  }

  const client = await pool.connect()
  let result

  try {
    await beginIssueWork(client)

    const found = await client.query(
      `SELECT id, title, status, department_id, building_id
       FROM clusters
       WHERE id = $1
       FOR UPDATE`,
      [req.params.id]
    )

    if (found.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    const issue = found.rows[0]

    if (issue.status === 'resolved') {
      throw new AppError(409, 'ISSUE_RESOLVED', 'A resolved issue is closed, so it cannot be split.')
    }

    // The published posts of this issue, oldest first
    const posts = await client.query(
      `SELECT id, target, category, content, department_id, building_id, created_at
       FROM posts
       WHERE cluster_id = $1 AND status = 'published'
       ORDER BY created_at ASC, id ASC`,
      [issue.id]
    )

    const chosen = new Set(data.postIds)
    const moving = posts.rows.filter((post) => chosen.has(post.id))

    if (moving.length !== chosen.size) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One of the chosen posts is not part of this issue.', {
        field: 'postIds'
      })
    }

    if (moving.length === posts.rowCount) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Leave at least one post in the original issue.', {
        field: 'postIds'
      })
    }

    // The new issue takes its target, category, building and department from the earliest moved post
    const first = moving[0]
    const keywords = topKeywords(
      moving.map((post) => post.content),
      { exclude: [first.target], limit: 3 }
    )

    const created = await client.query(
      `INSERT INTO clusters (title, category, target, status, department_id, building_id, first_reported_at)
       VALUES ($1, $2, $3, 'open', $4, $5, $6)
       RETURNING id, title`,
      [
        makeTitle(first.target, keywords),
        first.category,
        first.target,
        first.department_id || issue.department_id || null,
        first.building_id || issue.building_id || null,
        first.created_at
      ]
    )

    const newIssue = created.rows[0]

    await client.query('UPDATE posts SET cluster_id = $1 WHERE id = ANY($2::uuid[])', [newIssue.id, data.postIds])

    const note = `Split from "${issue.title}"${data.note ? `. ${data.note}` : ''}`

    await client.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, note, changed_by)
       VALUES ($1, NULL, 'open', $2, $3)`,
      [newIssue.id, note, req.user.id]
    )

    await refreshClusterStats(client, issue.id)
    await refreshClusterStats(client, newIssue.id)

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'split_issue',
      entityType: 'issue',
      entityId: issue.id,
      details: {
        title: issue.title,
        newIssueId: newIssue.id,
        newTitle: newIssue.title,
        movedPosts: moving.length,
        note: data.note || ''
      }
    })

    await client.query('COMMIT')

    result = { issueId: newIssue.id, fromIssueId: issue.id, movedPosts: moving.length }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  return res.status(201).json({
    message: `Issue split. ${result.movedPosts} ${result.movedPosts === 1 ? 'post' : 'posts'} moved to a new issue.`,
    ...result
  })
})

// ---------------------------------------------------------------
// PATCH /api/issues/:id/status   body: { status, note? }   (admin only, FR15)
// Moves the issue along the workflow. All of it happens in ONE transaction, so it is saved completely or not at all:
//   1. the new status
//   2. a status history row (old status, new status, note, who, when)  -> the accountability timeline
//   3. an audit row
// The row is locked first, and the status is read again AFTER the lock, so two admins pressing a button at the same
// moment cannot both succeed: the second one finds the new status and is refused.
// ---------------------------------------------------------------
router.patch('/:id/status', adminGuards, async (req, res) => {
  assertIssueId(req.params.id)

  const data = parseBody(statusSchema, req.body, BODY_MESSAGES)
  const note = data.note || ''

  const client = await pool.connect()
  let result

  try {
    await beginIssueWork(client)

    const found = await client.query('SELECT id, title, status FROM clusters WHERE id = $1 FOR UPDATE', [req.params.id])

    // An issue with no published post left is hidden everywhere, so it cannot be changed either
    const visible =
      found.rowCount > 0 &&
      (
        await client.query(
          `SELECT 1 FROM posts WHERE cluster_id = $1 AND status = 'published' LIMIT 1`,
          [req.params.id]
        )
      ).rowCount > 0

    if (!visible) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    const issue = found.rows[0]
    const allowed = TRANSITIONS[issue.status] || []

    if (!allowed.includes(data.status)) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `An issue that is ${STATUS_LABELS[issue.status].toLowerCase()} can only move to: ${allowed
          .map((value) => STATUS_LABELS[value])
          .join(', ')}.`,
        { currentStatus: issue.status, allowed }
      )
    }

    // Reopening a resolved issue is a serious step, so a reason is required
    if (data.status === 'open' && note.length < REASON_MIN) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Give a reason of at least ${REASON_MIN} characters to reopen an issue.`,
        { field: 'note' }
      )
    }

    await client.query('UPDATE clusters SET status = $2, updated_at = NOW() WHERE id = $1', [issue.id, data.status])

    const history = await client.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, note, changed_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, old_status, new_status, note, changed_at`,
      [issue.id, issue.status, data.status, note || null, req.user.id]
    )

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'change_issue_status',
      entityType: 'issue',
      entityId: issue.id,
      details: { title: issue.title, from: issue.status, to: data.status, note }
    })

    // H28 adds the notifications for the people who said me too on this issue, right here, inside the same
    // transaction:  await notifyIssueFollowers(client, issue.id, ...)

    await client.query('COMMIT')

    const row = history.rows[0]

    result = {
      issueId: issue.id,
      previousStatus: issue.status,
      status: data.status,
      nextStatuses: TRANSITIONS[data.status] || [],
      historyEntry: {
        id: row.id,
        oldStatus: row.old_status,
        newStatus: row.new_status,
        note: row.note,
        changedAt: row.changed_at,
        byStaff: true
      }
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  return res.json({ message: `Status changed to ${STATUS_LABELS[result.status].toLowerCase()}.`, ...result })
})

// ---------------------------------------------------------------
// POST /api/issues/:id/responses   body: { body }   (admin only, FR14)
// A public official response. It is saved, the issue counts as active again (updated_at), and an audit row is
// written, all in one transaction. The admin is never named in the answer: the page only shows "Official response".
// A response is allowed on any status, so a resolved issue can get a closing message too.
// ---------------------------------------------------------------
router.post('/:id/responses', adminGuards, async (req, res) => {
  assertIssueId(req.params.id)

  const data = parseBody(responseSchema, req.body, BODY_MESSAGES)

  if (data.body.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', BODY_MESSAGES.body, { field: 'body' })
  }

  const client = await pool.connect()
  let response

  try {
    await client.query('BEGIN')

    const found = await client.query('SELECT id, title FROM clusters WHERE id = $1 FOR UPDATE', [req.params.id])

    const visible =
      found.rowCount > 0 &&
      (
        await client.query(
          `SELECT 1 FROM posts WHERE cluster_id = $1 AND status = 'published' LIMIT 1`,
          [req.params.id]
        )
      ).rowCount > 0

    if (!visible) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    const issue = found.rows[0]

    const inserted = await client.query(
      `INSERT INTO official_responses (cluster_id, admin_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, body, created_at`,
      [issue.id, req.user.id, data.body]
    )

    await client.query('UPDATE clusters SET updated_at = NOW() WHERE id = $1', [issue.id])

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'post_response',
      entityType: 'issue',
      entityId: issue.id,
      details: { title: issue.title, excerpt: data.body.slice(0, 120) }
    })

    // No notification is written here. Each person's notifications are created when they ask for them
    // (utils/notify.js), so no author hash is ever matched to an activity hash.

    await client.query('COMMIT')

    const row = inserted.rows[0]
    response = { id: row.id, body: row.body, createdAt: row.created_at }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  return res.status(201).json({ message: 'Official response posted.', response })
})

export default router