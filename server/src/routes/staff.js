import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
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
const POST_COLUMNS = `
  p.id, p.category, p.target, p.rating, p.content, p.sentiment_label, p.floor, p.room,
  b.name AS building_name, p.created_at,
  (SELECT COUNT(*)::int
   FROM posts o
   WHERE o.author_hash = p.author_hash AND o.status = 'held' AND o.id <> p.id) AS same_author_held`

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

async function loadCounts() {
  const result = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM posts WHERE status = 'held') AS held,
       (SELECT COUNT(DISTINCT r.post_id)::int
        FROM post_reports r
        JOIN posts p ON p.id = r.post_id
        WHERE r.status = 'open' AND p.status = 'published') AS reported`
  )

  return { held: result.rows[0].held, reported: result.rows[0].reported }
}

router.get('/queue', async (req, res) => {
  const query = validate(queueSchema, { ...req.query })
  let rows

  if (query.tab === 'held') {
    const result = await pool.query(
      `SELECT ${POST_COLUMNS}, p.hold_reason, COUNT(*) OVER()::int AS total
       FROM posts p
       LEFT JOIN buildings b ON b.id = p.building_id
       WHERE p.status = 'held'
       ORDER BY p.created_at ASC, p.id ASC
       LIMIT $1 OFFSET $2`,
      [query.limit, query.offset]
    )

    rows = result.rows.map((row) => ({ row, item: { ...formatPostRow(row), holdReason: row.hold_reason } }))
  } else if (query.tab === 'reported') {
    const result = await pool.query(
      `SELECT ${POST_COLUMNS}, r.report_count, r.reasons, r.last_reported_at, COUNT(*) OVER()::int AS total
       FROM posts p
       JOIN LATERAL (
         SELECT COUNT(*)::int AS report_count,
                MAX(created_at) AS last_reported_at,
                (ARRAY_AGG(reason ORDER BY created_at DESC))[1:5] AS reasons
         FROM post_reports
         WHERE post_id = p.id AND status = 'open'
       ) r ON r.report_count > 0
       LEFT JOIN buildings b ON b.id = p.building_id
       WHERE p.status = 'published'
       ORDER BY r.report_count DESC, r.last_reported_at ASC, p.id ASC
       LIMIT $1 OFFSET $2`,
      [query.limit, query.offset]
    )

    rows = result.rows.map((row) => ({
      row,
      item: {
        ...formatPostRow(row),
        reportCount: row.report_count,
        reasons: row.reasons || [],
        lastReportedAt: row.last_reported_at
      }
    }))
  } else {
    const result = await pool.query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
              u.email AS actor_email, COUNT(*) OVER()::int AS total
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.entity_type = 'post'
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $1 OFFSET $2`,
      [query.limit, query.offset]
    )

    rows = result.rows.map((row) => ({
      row,
      item: {
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        details: row.details || {},
        actorEmail: row.actor_email,
        createdAt: row.created_at
      }
    }))
  }

  const total = rows.length > 0 ? rows[0].row.total : 0
  const counts = await loadCounts()

  return res.json({
    tab: query.tab,
    items: rows.map((entry) => entry.item),
    total,
    hasMore: query.offset + rows.length < total,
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
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const found = await client.query(
      `SELECT p.id, p.status, p.author_hash, p.target, p.category,
              EXISTS (SELECT 1 FROM post_reports r WHERE r.post_id = p.id AND r.status = 'open') AS has_open_reports
       FROM posts p
       WHERE p.id = $1
       FOR UPDATE`,
      [postId]
    )

    if (found.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Post not found.')
    }

    const post = found.rows[0]

    // A moderator cannot decide on their own post. This also means nobody can ban their own pseudonym.
    if (post.author_hash === authorHash(staffUser.id)) {
      throw new AppError(403, 'OWN_POST', 'You cannot moderate your own post.')
    }

    const needsDecision = post.status === 'held' || (post.status === 'published' && post.has_open_reports)

    if (!needsDecision) {
      throw new AppError(409, 'ALREADY_HANDLED', 'This post was already handled. The list has been refreshed.')
    }

    const result = await work(client, post)

    await client.query('COMMIT')

    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

// ---------------------------------------------------------------
// POST /api/staff/posts/:id/approve
// A held post is published. A live post with reports is kept, and its reports are dismissed.
// ---------------------------------------------------------------
router.post('/posts/:id/approve', async (req, res) => {
  assertPostId(req.params.id)

  // Set inside the transaction, used after it has committed
  let publishedNow = false

  const result = await withLockedPost(req.params.id, req.user, async (client, post) => {
    const wasHeld = post.status === 'held'

    if (wasHeld) {
      await client.query(`UPDATE posts SET status = 'published' WHERE id = $1`, [post.id])
      publishedNow = true
    }

    const dismissed = await client.query(
      `UPDATE post_reports SET status = 'dismissed' WHERE post_id = $1 AND status = 'open'`,
      [post.id]
    )

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'approve_post',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        outcome: wasHeld ? 'published' : 'kept',
        dismissedReports: dismissed.rowCount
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

  const result = await withLockedPost(req.params.id, req.user, async (client, post) => {
    await client.query(`UPDATE posts SET status = 'rejected' WHERE id = $1`, [post.id])

    const actioned = await client.query(
      `UPDATE post_reports SET status = 'actioned' WHERE post_id = $1 AND status = 'open'`,
      [post.id]
    )

     // A rejected post no longer counts in its issue
    await refreshClustersOfPosts(client, [post.id])

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'reject_post',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        previousStatus: post.status,
        reason,
        closedReports: actioned.rowCount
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

  const result = await withLockedPost(req.params.id, req.user, async (client, post) => {
    const banned = await client.query(
      `INSERT INTO banned_pseudonyms (author_hash, reason, banned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (author_hash) DO NOTHING
       RETURNING author_hash`,
      [post.author_hash, reason, req.user.id]
    )

    const rejected = await client.query(
      `UPDATE posts
       SET status = 'rejected'
       WHERE (id = $2 OR (author_hash = $1 AND status = 'held'))
         AND status IN ('held', 'published')
       RETURNING id`,
      [post.author_hash, post.id]
    )

    const rejectedIds = rejected.rows.map((row) => row.id)
    
     // Rejected posts no longer count in their issues
    await refreshClustersOfPosts(client, rejectedIds)
    
    await client.query(
      `UPDATE post_reports SET status = 'actioned' WHERE status = 'open' AND post_id = ANY($1::uuid[])`,
      [rejectedIds]
    )

    await writeAudit(client, {
      actorId: req.user.id,
      action: 'ban_pseudonym',
      entityType: 'post',
      entityId: post.id,
      details: {
        target: post.target,
        category: post.category,
        reason,
        rejectedPosts: rejectedIds.length,
        alreadyBanned: banned.rowCount === 0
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
  const found = await pool.query(
    `SELECT c.id, c.title, c.status, c.target, c.building_id, b.name AS building_name,
            s.reports, s.first_reported, s.texts
     FROM clusters c
     LEFT JOIN buildings b ON b.id = c.building_id
     JOIN LATERAL (
       SELECT COUNT(*)::int AS reports,
              MIN(p.created_at) AS first_reported,
              (ARRAY_AGG(p.content ORDER BY p.created_at DESC))[1:20] AS texts
       FROM posts p
       WHERE p.cluster_id = c.id AND p.status = 'published'
     ) s ON s.reports > 0
     WHERE c.status <> 'resolved'
     ORDER BY c.updated_at DESC
     LIMIT $1`,
    [MAX_DUPLICATE_ISSUES]
  )

  const issues = found.rows.map((row) => ({ ...row, document: row.texts.join(' ') }))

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