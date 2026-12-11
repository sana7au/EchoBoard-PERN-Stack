import { Router } from 'express'
import { z } from 'zod'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import {
  Building,
  Cluster,
  ClusterStatusHistory,
  ClusterVote,
  Department,
  OfficialResponse,
  Post
} from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { attachViewer, checkNotBanned, requireAdmin, requireAuth, requireStaff, requireStudent } from '../middleware/auth.js'
import { cleanText } from '../utils/mask.js'
import { writeAudit } from '../utils/audit.js'
import { makeTitle, topKeywords } from '../utils/cluster.js'
import { refreshClusterStats } from '../utils/clusterPost.js'
import { withLock } from '../utils/mutex.js'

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
// The numbers of an issue (reports, average sentiment, first and last report) are stored on the cluster row and
// recalculated from its PUBLISHED posts by refreshClusterStats every time a post joins, leaves, is edited or
// is removed, so they always match the posts inside it. An issue with no published post left is hidden.
// This week / last week are worked out from the posts for the issues that are on the page.
// The viewer's activity hash only answers "did I say me too?". No author hash is read anywhere in this file.
// ---------------------------------------------------------------
function assertIssueId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
  }
}

const withPlaces = [
  { model: Building, as: 'building', attributes: ['name'], required: false },
  { model: Department, as: 'department', attributes: ['name'], required: false }
]

const ORDER_BY = {
  recent: [['last_reported_at', 'DESC'], ['id', 'DESC']],
  supported: [['supporter_count', 'DESC'], ['report_count', 'DESC'], ['id', 'DESC']],
  reports: [['report_count', 'DESC'], ['last_reported_at', 'DESC'], ['id', 'DESC']],
  // The Wall of fixes: the newest fix first. Issues that are not resolved have no date, so they go last.
  resolved: [['resolved_at', 'DESC NULLS LAST'], ['id', 'DESC']]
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
    building: row.building_id ? { id: row.building_id, name: row.building ? row.building.name : null } : null,
    department: row.department_id ? { id: row.department_id, name: row.department ? row.department.name : null } : null,
    stats: {
      reports: row.report_count,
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
    supporters: row.supporter_count,
    supported: row.supported,
    updatedAt: row.updated_at
  }
}

const ISSUE_COLUMNS = [
  'id', 'title', 'category', 'target', 'status', 'updated_at', 'building_id', 'department_id',
  'report_count', 'avg_sentiment', 'first_reported_at', 'last_reported_at',
  'supporter_count', 'acknowledged_at', 'resolved_at'
]

// Adds this week / last week and the viewer's own me-too to the issues of one page
async function withExtras(rows, viewer) {
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.id)
  const now = Date.now()
  const day = 24 * 60 * 60 * 1000

  const weekly = async (where) => {
    const counted = await Post.findAll({
      attributes: ['cluster_id', [sequelize.fn('COUNT', sequelize.col('id')), 'total']],
      where: { cluster_id: { [Op.in]: ids }, status: 'published', ...where },
      group: ['cluster_id'],
      raw: true
    })

    return new Map(counted.map((row) => [row.cluster_id, Number(row.total)]))
  }

  const [thisWeek, lastWeek, votes] = await Promise.all([
    weekly({ created_at: { [Op.gt]: new Date(now - 7 * day) } }),
    weekly({ created_at: { [Op.lte]: new Date(now - 7 * day), [Op.gt]: new Date(now - 14 * day) } }),
    viewer
      ? ClusterVote.findAll({
          attributes: ['cluster_id'],
          where: { cluster_id: { [Op.in]: ids }, activity_hash: viewer.activityHash },
          raw: true
        })
      : []
  ])

  const supported = new Set(votes.map((row) => row.cluster_id))

  return rows.map((row) => ({
    ...row,
    this_week: thisWeek.get(row.id) || 0,
    last_week: lastWeek.get(row.id) || 0,
    supported: supported.has(row.id)
  }))
}

// ---------------------------------------------------------------
// GET /api/issues?status=&sort=&category=&buildingId=&limit=&offset=   (public)
//   status: all (default), active (not resolved), open, acknowledged, in_progress, resolved
//   sort:   recent (newest report first), supported (most me-toos), reports (most reports), resolved
// ---------------------------------------------------------------
router.get('/', attachViewer, async (req, res) => {
  const query = parseListQuery(req.query)

  const where = { report_count: { [Op.gt]: 0 } }

  if (query.status === 'active') where.status = { [Op.ne]: 'resolved' }
  else if (query.status !== 'all') where.status = query.status

  if (query.category) where.category = query.category
  if (query.buildingId) where.building_id = query.buildingId

  const [total, found] = await Promise.all([
    Cluster.count({ where }),
    Cluster.findAll({
      attributes: ISSUE_COLUMNS,
      where,
      include: withPlaces,
      order: ORDER_BY[query.sort],
      limit: query.limit,
      offset: query.offset
    })
  ])

  const rows = await withExtras(
    found.map((row) => row.get({ plain: true })),
    req.viewer
  )

  return res.json({
    issues: rows.map(formatIssue),
    total,
    hasMore: query.offset + rows.length < total,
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

  const found = await Cluster.findOne({
    attributes: ISSUE_COLUMNS,
    where: { id: req.params.id, report_count: { [Op.gt]: 0 } },
    include: withPlaces
  })

  if (!found) {
    throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
  }

  const [posts, history, responses] = await Promise.all([
    Post.findAll({
      attributes: ['id', 'category', 'target', 'rating', 'content', 'sentiment_label', 'floor', 'room', 'created_at'],
      where: { cluster_id: req.params.id, status: 'published' },
      include: [{ model: Building, as: 'building', attributes: ['name'], required: false }],
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: DETAIL_POST_LIMIT
    }),
    ClusterStatusHistory.findAll({
      attributes: ['id', 'old_status', 'new_status', 'note', 'changed_at', 'changed_by'],
      where: { cluster_id: req.params.id },
      order: [['changed_at', 'ASC'], ['id', 'ASC']],
      raw: true
    }),
    OfficialResponse.findAll({
      attributes: ['id', 'body', 'created_at'],
      where: { cluster_id: req.params.id },
      order: [['created_at', 'ASC'], ['id', 'ASC']],
      raw: true
    })
  ])

  const [row] = await withExtras([found.get({ plain: true })], req.viewer)
  const issue = formatIssue(row)

  return res.json({
    issue,
    posts: posts
      .map((post) => post.get({ plain: true }))
      .map((post) => ({
        id: post.id,
        category: post.category,
        target: post.target,
        rating: post.rating,
        content: post.content,
        sentiment: post.sentiment_label,
        buildingName: post.building ? post.building.name : null,
        floor: post.floor,
        room: post.room,
        createdAt: post.created_at
      })),
    postsShown: posts.length,
    postsTotal: issue.stats.reports,
    history: history.map((entry) => ({
      id: entry.id,
      oldStatus: entry.old_status,
      newStatus: entry.new_status,
      note: entry.note,
      changedAt: entry.changed_at,
      byStaff: entry.changed_by !== null
    })),
    responses: responses.map((entry) => ({ id: entry.id, body: entry.body, createdAt: entry.created_at })),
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
  const issue = await Cluster.findOne({
    attributes: ['id'],
    where: { id: req.params.id, report_count: { [Op.gt]: 0 } },
    raw: true
  })

  if (!issue) {
    throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
  }

  let inserted = true

  try {
    // The vote and the stored supporter count change together, or not at all
    await sequelize.transaction(async (transaction) => {
      await ClusterVote.create({ cluster_id: issue.id, activity_hash: req.activityHash }, { transaction })
      await Cluster.increment('supporter_count', { by: 1, where: { id: issue.id }, transaction })
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      inserted = false
    } else if (error.name === 'SequelizeForeignKeyConstraintError') {
      // The issue was merged away a moment ago
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    } else {
      throw error
    }
  }

  const supporters = await ClusterVote.count({ where: { cluster_id: issue.id } })

  if (!inserted) {
    throw new AppError(409, 'ALREADY_SUPPORTED', 'You already said me too on this issue.', { supporters })
  }

  return res.status(201).json({ message: 'Me too counted.', supported: true, supporters })
})

// ---------------------------------------------------------------
// Merge, split and status changes share the same start: one transaction under the clustering lock.
// The clustering lock is the same one the clustering engine takes (utils/clusterPost.js), so a post that is
// being grouped at this moment cannot land in an issue that is deleted in the same breath.
// ---------------------------------------------------------------
function inIssueWork(work) {
  return withLock('cluster-engine', () => sequelize.transaction(work))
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

  const result = await inIssueWork(async (transaction) => {
    // Both rows are locked in id order, so two moderators merging the same pair cannot deadlock
    const locked = await Cluster.findAll({
      attributes: ['id', 'title', 'status'],
      where: { id: { [Op.in]: [data.sourceId, data.targetId] } },
      order: [['id', 'ASC']],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    const source = locked.find((row) => row.id === data.sourceId)
    const target = locked.find((row) => row.id === data.targetId)

    if (!source || !target) {
      throw new AppError(404, 'NOT_FOUND', 'One of the issues was not found. It may have been merged already.')
    }

    if (source.status === 'resolved' || target.status === 'resolved') {
      throw new AppError(409, 'ISSUE_RESOLVED', 'A resolved issue is closed, so it cannot be merged.')
    }

    const [movedPosts] = await Post.update({ cluster_id: target.id }, { where: { cluster_id: source.id }, transaction })

    // The me-toos move too. A person who supported both issues keeps one (duplicates are ignored).
    const sourceVotes = await ClusterVote.findAll({
      attributes: ['activity_hash', 'created_at'],
      where: { cluster_id: source.id },
      raw: true,
      transaction
    })

    if (sourceVotes.length > 0) {
      await ClusterVote.bulkCreate(
        sourceVotes.map((vote) => ({ cluster_id: target.id, activity_hash: vote.activity_hash, created_at: vote.created_at })),
        { ignoreDuplicates: true, transaction }
      )
    }

    await OfficialResponse.update({ cluster_id: target.id }, { where: { cluster_id: source.id }, transaction })

    // The source issue's votes and history go with it (ON DELETE CASCADE). Its posts already moved out.
    await Cluster.destroy({ where: { id: source.id }, transaction })

    const supporters = await ClusterVote.count({ where: { cluster_id: target.id }, transaction })
    await Cluster.update({ supporter_count: supporters }, { where: { id: target.id }, transaction })

    await refreshClusterStats(transaction, target.id)

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'merge_issues',
      entityType: 'issue',
      entityId: target.id,
      details: {
        sourceId: source.id,
        sourceTitle: source.title,
        targetTitle: target.title,
        movedPosts,
        note: data.note || ''
      }
    })

    return { issueId: target.id, movedPosts }
  })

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

  const result = await inIssueWork(async (transaction) => {
    const issue = await Cluster.findByPk(req.params.id, {
      attributes: ['id', 'title', 'status', 'department_id', 'building_id'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    if (!issue) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    if (issue.status === 'resolved') {
      throw new AppError(409, 'ISSUE_RESOLVED', 'A resolved issue is closed, so it cannot be split.')
    }

    // The published posts of this issue, oldest first
    const posts = await Post.findAll({
      attributes: ['id', 'target', 'category', 'content', 'department_id', 'building_id', 'created_at'],
      where: { cluster_id: issue.id, status: 'published' },
      order: [['created_at', 'ASC'], ['id', 'ASC']],
      raw: true,
      transaction
    })

    const chosen = new Set(data.postIds)
    const moving = posts.filter((post) => chosen.has(post.id))

    if (moving.length !== chosen.size) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One of the chosen posts is not part of this issue.', {
        field: 'postIds'
      })
    }

    if (moving.length === posts.length) {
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

    const newIssue = await Cluster.create(
      {
        title: makeTitle(first.target, keywords),
        category: first.category,
        target: first.target,
        status: 'open',
        department_id: first.department_id || issue.department_id || null,
        building_id: first.building_id || issue.building_id || null,
        first_reported_at: first.created_at
      },
      { transaction }
    )

    await Post.update({ cluster_id: newIssue.id }, { where: { id: { [Op.in]: data.postIds } }, transaction })

    const note = `Split from "${issue.title}"${data.note ? `. ${data.note}` : ''}`

    await ClusterStatusHistory.create(
      { cluster_id: newIssue.id, old_status: null, new_status: 'open', note, changed_by: req.user.id },
      { transaction }
    )

    await refreshClusterStats(transaction, issue.id)
    await refreshClusterStats(transaction, newIssue.id)

    await writeAudit(transaction, {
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

    return { issueId: newIssue.id, fromIssueId: issue.id, movedPosts: moving.length }
  })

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

  const result = await inIssueWork(async (transaction) => {
    const issue = await Cluster.findByPk(req.params.id, {
      attributes: ['id', 'title', 'status', 'acknowledged_at'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    // An issue with no published post left is hidden everywhere, so it cannot be changed either
    const visible =
      issue && (await Post.count({ where: { cluster_id: issue.id, status: 'published' }, transaction })) > 0

    if (!visible) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    const previousStatus = issue.status
    const allowed = TRANSITIONS[previousStatus] || []

    if (!allowed.includes(data.status)) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `An issue that is ${STATUS_LABELS[previousStatus].toLowerCase()} can only move to: ${allowed
          .map((value) => STATUS_LABELS[value])
          .join(', ')}.`,
        { currentStatus: previousStatus, allowed }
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

    const changedAt = new Date()
    const values = { status: data.status, updated_at: changedAt }

    // The accountability times are kept on the issue: the FIRST acknowledgement and the LATEST resolution
    if (data.status === 'acknowledged' && !issue.acknowledged_at) values.acknowledged_at = changedAt
    if (data.status === 'resolved') values.resolved_at = changedAt

    await issue.update(values, { transaction })

    const entry = await ClusterStatusHistory.create(
      {
        cluster_id: issue.id,
        old_status: previousStatus,
        new_status: data.status,
        note: note || null,
        changed_by: req.user.id,
        changed_at: changedAt
      },
      { transaction }
    )

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'change_issue_status',
      entityType: 'issue',
      entityId: issue.id,
      details: { title: issue.title, from: previousStatus, to: data.status, note }
    })

    // Notifications are not written here. Each person's notifications are created when they ask for them
    // (utils/notify.js), so no author hash is ever matched to an activity hash.

    return {
      issueId: issue.id,
      previousStatus,
      status: data.status,
      nextStatuses: TRANSITIONS[data.status] || [],
      historyEntry: {
        id: entry.id,
        oldStatus: entry.old_status,
        newStatus: entry.new_status,
        note: entry.note,
        changedAt: entry.changed_at,
        byStaff: true
      }
    }
  })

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

  const response = await sequelize.transaction(async (transaction) => {
    const issue = await Cluster.findByPk(req.params.id, {
      attributes: ['id', 'title'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    const visible =
      issue && (await Post.count({ where: { cluster_id: issue.id, status: 'published' }, transaction })) > 0

    if (!visible) {
      throw new AppError(404, 'NOT_FOUND', 'Issue not found.')
    }

    const created = await OfficialResponse.create(
      { cluster_id: issue.id, admin_id: req.user.id, body: data.body },
      { transaction }
    )

    await issue.update({ updated_at: new Date() }, { transaction })

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'post_response',
      entityType: 'issue',
      entityId: issue.id,
      details: { title: issue.title, excerpt: data.body.slice(0, 120) }
    })

    return { id: created.id, body: created.body, createdAt: created.created_at }
  })

  return res.status(201).json({ message: 'Official response posted.', response })
})

export default router