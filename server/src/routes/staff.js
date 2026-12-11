import { Router } from 'express'
import { z } from 'zod'
import { Op, fn, col } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { AuditLog, BannedPseudonym, Building, Cluster, Post, PostReport, User } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { requireAuth, requireStaff } from '../middleware/auth.js'
import { authorHash } from '../utils/hmac.js'
import { cleanText } from '../utils/mask.js'
import { writeAudit } from '../utils/audit.js'
import { queueClustering, refreshClustersOfPosts } from '../utils/clusterPost.js'
import { sharedKeywords, tfidfSimilarities } from '../utils/cluster.js'

const router = Router()

// Everything under /api/staff needs a signed-in moderator or admin.
// requireAuth reads the role from the database again, so a demoted account loses access at once.
router.use(requireAuth, requireStaff)

// ---------------------------------------------------------------
// Rules
// ---------------------------------------------------------------
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TABS = ['held', 'reported', 'history']

const queueSchema = z.object({
  tab: z.enum(TABS).default('held'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
})

const reasonSchema = z.object({
  reason: z.string().max(200).optional()
})

const FIELD_MESSAGES = {
  tab: 'Tab must be held, reported or history.',
  limit: 'Limit must be a whole number from 1 to 50.',
  offset: 'Offset must be a whole number from 0.',
  reason: 'The reason must be 200 characters or fewer.'
}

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

// Reads the optional reason from the body. HTML is stripped first. Ban needs a real reason.
function parseReason(body, { required = false } = {}) {
  const raw = { ...(body && typeof body === 'object' ? body : {}) }

  if (typeof raw.reason === 'string') {
    raw.reason = cleanText(raw.reason)
  }

  const data = validate(reasonSchema, raw)
  const reason = data.reason || ''

  if (required && reason.length < 3) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Give a reason of at least 3 characters.', { field: 'reason' })
  }

  return reason
}

function assertPostId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

// ---------------------------------------------------------------
// GET /api/staff/queue?tab=held|reported|history&limit=20&offset=0
//
// held      posts waiting for a decision, oldest first (the reason comes from the banned word list)
// reported  live posts with open reports, most reported first
// history   the moderation actions from audit_logs, newest first
//
// author_hash is never selected for the client. sameAuthorHeld is only a count of OTHER held posts
// from the same pseudonym, so a moderator can see what a ban would also reject.
// counts gives the numbers for the tab badges.
// ---------------------------------------------------------------
const POST_COLUMNS = [
  'id', 'author_hash', 'status', 'category', 'target', 'rating', 'content', 'sentiment_label',
  'floor', 'room', 'created_at', 'hold_reason'
]

const withBuildingName = { model: Building, as: 'building', attributes: ['name'], required: false }

// How many OTHER held posts each author of these posts has (the author hash is only used to count, never sent out)
async function sameAuthorHeld(rows) {
  const hashes = [...new Set(rows.map((row) => row.author_hash))]

  if (hashes.length === 0) return new Map()

  const counted = await Post.findAll({
    attributes: ['author_hash', [fn('COUNT', col('id')), 'total']],
    where: { status: 'held', author_hash: { [Op.in]: hashes } },
    group: ['author_hash'],
    raw: true
  })

  return new Map(counted.map((row) => [row.author_hash, Number(row.total)]))
}

function formatPostRow(row) {
  return {
    id: row.id,
    category: row.category,
    target: row.target,
    rating: row.rating,
    content: row.content,
    sentiment: row.sentiment_label,
    buildingName: row.building_name,
    floor: row.floor,
    room: row.room,
    createdAt: row.created_at,
    sameAuthorHeld: row.same_author_held
  }
}

// Turns post rows (with their building) into flat rows that formatPostRow reads
async function flattenPosts(instances) {
  const rows = instances.map((instance) => instance.get({ plain: true }))
  const held = await sameAuthorHeld(rows)

  return rows.map((row) => ({
    ...row,
    building_name: row.building ? row.building.name : null,
    // the post itself is one of the held posts of its author when it is held
    same_author_held: Math.max(0, (held.get(row.author_hash) || 0) - (row.status === 'held' ? 1 : 0))
  }))
}

// Posts that are live and have at least one open report, most reported first (then the one reported longest ago).
// One row per post: { post_id, report_count, last_reported_at }.
async function reportedPostRows() {
  return PostReport.findAll({
    attributes: [
      'post_id',
      [fn('COUNT', col('post_reports.id')), 'report_count'],
      [fn('MAX', col('post_reports.created_at')), 'last_reported_at']
    ],
    where: { status: 'open' },
    include: [{ model: Post, as: 'post', attributes: [], required: true, where: { status: 'published' } }],
    group: ['post_reports.post_id'],
    order: [[fn('COUNT', col('post_reports.id')), 'DESC'], [fn('MAX', col('post_reports.created_at')), 'ASC'], ['post_id', 'ASC']],
    raw: true
  })
}

async function loadCounts() {
  const [held, reported] = await Promise.all([
    Post.count({ where: { status: 'held' } }),
    PostReport.count({
      distinct: true,
      col: 'post_id',
      where: { status: 'open' },
      include: [{ model: Post, as: 'post', attributes: [], required: true, where: { status: 'published' } }]
    })
  ])

  return { held, reported }
}

router.get('/queue', async (req, res) => {
  const query = validate(queueSchema, { ...req.query })
  let items
  let total

  if (query.tab === 'held') {
    const where = { status: 'held' }

    const [count, found] = await Promise.all([
      Post.count({ where }),
      Post.findAll({
        attributes: POST_COLUMNS,
        where,
        include: [withBuildingName],
        order: [['created_at', 'ASC'], ['id', 'ASC']],
        limit: query.limit,
        offset: query.offset
      })
    ])

    total = count
    items = (await flattenPosts(found)).map((row) => ({ ...formatPostRow(row), holdReason: row.hold_reason }))
  } else if (query.tab === 'reported') {
    const reported = await reportedPostRows()
    const page = reported.slice(query.offset, query.offset + query.limit)
    const ids = page.map((row) => row.post_id)

    total = reported.length

    const [found, reports] = await Promise.all([
      Post.findAll({ attributes: POST_COLUMNS, where: { id: { [Op.in]: ids } }, include: [withBuildingName] }),
      PostReport.findAll({
        attributes: ['post_id', 'reason'],
        where: { post_id: { [Op.in]: ids }, status: 'open' },
        order: [['created_at', 'DESC']],
        raw: true
      })
    ])

    const byId = new Map((await flattenPosts(found)).map((row) => [row.id, row]))

    items = page.map((entry) => ({
      ...formatPostRow(byId.get(entry.post_id)),
      reportCount: Number(entry.report_count),
      reasons: reports.filter((report) => report.post_id === entry.post_id).slice(0, 5).map((report) => report.reason),
      lastReportedAt: entry.last_reported_at
    }))
  } else {
    const where = { entity_type: 'post' }

    const [count, found] = await Promise.all([
      AuditLog.count({ where }),
      AuditLog.findAll({
        attributes: ['id', 'action', 'entity_type', 'entity_id', 'details', 'created_at'],
        where,
        include: [{ model: User, as: 'actor', attributes: ['email'], required: false }],
        order: [['created_at', 'DESC'], ['id', 'DESC']],
        limit: query.limit,
        offset: query.offset
      })
    ])

    total = count
    items = found
      .map((instance) => instance.get({ plain: true }))
      .map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        details: row.details || {},
        actorEmail: row.actor ? row.actor.email : null,
        createdAt: row.created_at
      }))
  }

  const counts = await loadCounts()

  return res.json({
    tab: query.tab,
    items,
    total,
    hasMore: query.offset + items.length < total,
    counts
  })
})

// ---------------------------------------------------------------
// Moderating one post. Approve, reject and ban all follow the same steps:
//   1. open a transaction and lock the post row (two moderators cannot act on it at the same moment)
//   2. refuse if it is not found, if it is the caller's own post, or if it needs no decision any more
//   3. do the work and write the audit row IN THE SAME TRANSACTION
// A post needs a decision when it is held, or when it is live and has open reports.
// ---------------------------------------------------------------
async function withLockedPost(postId, staffUser, work) {
  return sequelize.transaction(async (transaction) => {
    const post = await Post.findByPk(postId, {
      attributes: ['id', 'status', 'author_hash', 'target', 'category'],
      lock: transaction.LOCK.UPDATE,
      transaction
    })

    if (!post) {
      throw new AppError(404, 'NOT_FOUND', 'Post not found.')
    }

    // A moderator cannot decide on their own post. This also means nobody can ban their own pseudonym.
    if (post.author_hash === authorHash(staffUser.id)) {
      throw new AppError(403, 'OWN_POST', 'You cannot moderate your own post.')
    }

    const openReports = await PostReport.count({ where: { post_id: post.id, status: 'open' }, transaction })
    const needsDecision = post.status === 'held' || (post.status === 'published' && openReports > 0)

    if (!needsDecision) {
      throw new AppError(409, 'ALREADY_HANDLED', 'This post was already handled. The list has been refreshed.')
    }

    return work(transaction, post)
  })
}

// ---------------------------------------------------------------
// POST /api/staff/posts/:id/approve
// A held post is published. A live post with reports is kept, and its reports are dismissed.
// ---------------------------------------------------------------
router.post('/posts/:id/approve', async (req, res) => {
  assertPostId(req.params.id)

  // Set inside the transaction, used after it has committed
  let publishedNow = false

  const result = await withLockedPost(req.params.id, req.user, async (transaction, post) => {
    const wasHeld = post.status === 'held'

    if (wasHeld) {
      await post.update({ status: 'published' }, { transaction })
      publishedNow = true
    }

    const [dismissed] = await PostReport.update(
      { status: 'dismissed' },
      { where: { post_id: post.id, status: 'open' }, transaction }
    )

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'approve_post',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        outcome: wasHeld ? 'published' : 'kept',
        dismissedReports: dismissed
      }
    })

    return {
      message: wasHeld ? 'Post approved and published.' : 'Post kept. The reports were dismissed.',
      status: 'published'
    }
  })

  // The post is saved and visible now, so grouping it into an issue can start. It never blocks the answer.
  if (publishedNow) queueClustering(req.params.id)

  return res.json({ ...result, id: req.params.id })
})

// ---------------------------------------------------------------
// POST /api/staff/posts/:id/reject      body: { reason? }
// The post is hidden from everyone. Its open reports are marked as actioned.
// ---------------------------------------------------------------
router.post('/posts/:id/reject', async (req, res) => {
  assertPostId(req.params.id)

  const reason = parseReason(req.body)

  const result = await withLockedPost(req.params.id, req.user, async (transaction, post) => {
    const previousStatus = post.status

    await post.update({ status: 'rejected' }, { transaction })

    const [actioned] = await PostReport.update(
      { status: 'actioned' },
      { where: { post_id: post.id, status: 'open' }, transaction }
    )

    // A rejected post no longer counts in its issue
    await refreshClustersOfPosts(transaction, [post.id])

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'reject_post',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        previousStatus,
        reason,
        closedReports: actioned
      }
    })

    return { message: 'Post rejected. It is hidden from the feed.', status: 'rejected' }
  })

  return res.json({ ...result, id: req.params.id })
})

// ---------------------------------------------------------------
// POST /api/staff/posts/:id/ban         body: { reason }  (3 to 200 characters)
// Bans the pseudonym behind this post without ever showing who it is:
//   - the hash goes into banned_pseudonyms (checkNotBanned then refuses it everywhere)
//   - this post and every OTHER held post from the same pseudonym are rejected
//   - open reports on those posts are marked as actioned
// Posts of that pseudonym that are already live stay live. They can be reported and rejected one by one.
// ---------------------------------------------------------------
router.post('/posts/:id/ban', async (req, res) => {
  assertPostId(req.params.id)

  const reason = parseReason(req.body, { required: true })

  const result = await withLockedPost(req.params.id, req.user, async (transaction, post) => {
    const [, created] = await BannedPseudonym.findOrCreate({
      where: { author_hash: post.author_hash },
      defaults: { reason, banned_by: req.user.id },
      transaction
    })

    // This post, and every OTHER held post of the same pseudonym, are rejected
    const [, rejected] = await Post.update(
      { status: 'rejected' },
      {
        where: {
          [Op.and]: [
            { status: { [Op.in]: ['held', 'published'] } },
            { [Op.or]: [{ id: post.id }, { author_hash: post.author_hash, status: 'held' }] }
          ]
        },
        returning: true,
        transaction
      }
    )

    const rejectedIds = rejected.map((row) => row.id)

    // Rejected posts no longer count in their issues
    await refreshClustersOfPosts(transaction, rejectedIds)

    await PostReport.update(
      { status: 'actioned' },
      { where: { status: 'open', post_id: { [Op.in]: rejectedIds } }, transaction }
    )

    await writeAudit(transaction, {
      actorId: req.user.id,
      action: 'ban_pseudonym',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        reason,
        rejectedPosts: rejectedIds.length,
        alreadyBanned: !created
      }
    })

    return {
      message: `Pseudonym banned. ${plural(rejectedIds.length, 'post')} rejected.`,
      status: 'rejected',
      rejectedPosts: rejectedIds.length
    }
  })

  return res.json({ ...result, id: req.params.id })
})

// ---------------------------------------------------------------
// GET /api/staff/duplicates   (moderators and admins)
// Pairs of ACTIVE issues that may be the same problem, for the duplicate panel.
//   - Only issues of the same building or the same target are compared (the clustering engine groups posts that way too)
//   - Each issue is one document: its newest posts joined together
//   - The score is the TF-IDF cosine similarity of the two documents (utils/cluster.js)
//   - The pair is shown only from DUPLICATE_MIN_SIMILARITY. Lower it to see more pairs, raise it to see fewer.
// keep is the issue with more reports (the older one if equal): the smaller issue merges into it.
// No author is read anywhere: only the text of published posts and counts.
// ---------------------------------------------------------------
const DUPLICATE_MIN_SIMILARITY = 0.2
const MAX_DUPLICATE_ISSUES = 100
const MAX_DUPLICATE_PAIRS = 30

function summarizeIssue(issue) {
  return {
    id: issue.id,
    title: issue.title,
    status: issue.status,
    target: issue.target,
    buildingName: issue.building_name,
    reports: issue.reports
  }
}

router.get('/duplicates', async (req, res) => {
  const found = await Cluster.findAll({
    attributes: ['id', 'title', 'status', 'target', 'building_id', 'report_count', 'first_reported_at'],
    where: { status: { [Op.ne]: 'resolved' }, report_count: { [Op.gt]: 0 } },
    include: [withBuildingName],
    order: [['updated_at', 'DESC']],
    limit: MAX_DUPLICATE_ISSUES
  })

  // The newest 20 published posts of each issue are its "document"
  const texts = await Post.findAll({
    attributes: ['cluster_id', 'content'],
    where: { cluster_id: { [Op.in]: found.map((row) => row.id) }, status: 'published' },
    order: [['created_at', 'DESC']],
    raw: true
  })

  const documents = new Map()

  for (const row of texts) {
    const list = documents.get(row.cluster_id) || []
    if (list.length < 20) list.push(row.content)
    documents.set(row.cluster_id, list)
  }

  const issues = found
    .map((instance) => instance.get({ plain: true }))
    .map((row) => ({
      ...row,
      building_name: row.building ? row.building.name : null,
      reports: row.report_count,
      first_reported: row.first_reported_at,
      document: (documents.get(row.id) || []).join(' ')
    }))

  const sameSpot = (a, b) =>
    (a.building_id && a.building_id === b.building_id) || a.target.toLowerCase() === b.target.toLowerCase()

  const pairs = []

  for (let index = 0; index < issues.length; index += 1) {
    const a = issues[index]
    const others = issues.slice(index + 1).filter((b) => sameSpot(a, b))

    if (others.length === 0) continue

    const similarities = tfidfSimilarities(
      a.document,
      others.map((b) => b.document)
    )

    others.forEach((b, position) => {
      const similarity = similarities[position]

      if (similarity < DUPLICATE_MIN_SIMILARITY) return

      const aKeeps = a.reports > b.reports || (a.reports === b.reports && a.first_reported <= b.first_reported)
      const keep = aKeeps ? a : b
      const merge = aKeeps ? b : a

      pairs.push({
        id: `${keep.id}:${merge.id}`,
        similarity: Math.round(similarity * 1000) / 1000,
        keywords: sharedKeywords(a.document, b.document, 6),
        keep: summarizeIssue(keep),
        merge: summarizeIssue(merge)
      })
    })
  }

  pairs.sort((x, y) => y.similarity - x.similarity)

  return res.json({
    pairs: pairs.slice(0, MAX_DUPLICATE_PAIRS),
    total: pairs.length,
    minSimilarity: DUPLICATE_MIN_SIMILARITY
  })
})

export default router