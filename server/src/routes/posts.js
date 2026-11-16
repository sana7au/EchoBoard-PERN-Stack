import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { checkNotBanned, requireAuth, requireStudent } from '../middleware/auth.js'
import { cleanText, findBannedWords, maskPersonalDetails } from '../utils/mask.js'
import { scorePost } from '../utils/sentiment.js'

const router = Router()

// Every post route that changes data needs: signed in, student or staff, and not banned.
// checkNotBanned also sets req.authorHash (never sent to the client).
const guards = [requireAuth, requireStudent, checkNotBanned]

// ---------------------------------------------------------------
// Validation (FR5)
// ---------------------------------------------------------------
const CATEGORIES = ['course', 'facility', 'event', 'faculty', 'other']
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ratingField = z.number().int().min(1).max(5)
const targetField = z.string().min(2).max(100)
const contentField = z.string().min(10).max(1000)

const createSchema = z.object({
  category: z.enum(CATEGORIES),
  target: targetField,
  rating: ratingField,
  content: contentField,
  buildingId: z.string().regex(UUID_PATTERN).nullish(),
  floor: z.string().max(20).nullish(),
  room: z.string().max(30).nullish()
})

const editSchema = z
  .object({
    target: targetField.optional(),
    rating: ratingField.optional(),
    content: contentField.optional()
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Send at least one field to change: content, rating or target.'
  })

const FIELD_MESSAGES = {
  category: 'Choose a category: course, facility, event, faculty or other.',
  target: 'Target must be 2 to 100 characters (for example CS-332, Library or Cafeteria).',
  rating: 'Rating must be a whole number from 1 to 5.',
  content: 'Feedback must be 10 to 1000 characters.',
  buildingId: 'Choose a valid building.',
  floor: 'Floor must be 20 characters or fewer.',
  room: 'Room must be 30 characters or fewer.',
  q: 'Search text must be 2 to 100 characters.',
  sentiment: 'Sentiment must be positive, neutral or negative.',
  sort: 'Sort must be newest, oldest or top.',
  limit: 'Limit must be a whole number from 1 to 50.',
  cursor: 'This page link is not valid. Please reload the feed.'
}

// Validates with zod and turns the first problem into the standard error shape.
function validate(schema, raw) {
  const result = schema.safeParse(raw)

  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path[0]
    const message = FIELD_MESSAGES[field] || issue.message || 'Invalid request.'
    throw new AppError(400, 'VALIDATION_ERROR', message, field ? { field } : {})
  }

  return result.data
}

// Strips HTML from the text fields, then validates. Any field not listed in the schema is ignored,
// so a client can never send its own author hash.
function parseBody(schema, body) {
  const raw = { ...(body && typeof body === 'object' ? body : {}) }

  for (const key of ['target', 'content', 'floor', 'room']) {
    if (typeof raw[key] === 'string') {
      raw[key] = cleanText(raw[key])
    }
  }

  return validate(schema, raw)
}

function assertPostId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }
}

// What the client receives after creating or editing their own post. Never includes author_hash.
function formatPost(row) {
  return {
    id: row.id,
    category: row.category,
    target: row.target,
    rating: row.rating,
    content: row.content,
    status: row.status,
    sentiment: row.sentiment_label,
    buildingId: row.building_id,
    floor: row.floor,
    room: row.room,
    editableUntil: row.editable_until,
    createdAt: row.created_at
  }
}

const RETURNING_COLUMNS =
  'id, category, target, rating, content, status, sentiment_label, building_id, floor, room, editable_until, created_at'

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------

// The department the feedback is ABOUT. Never the author's own department (that would leak identity).
// 1) a course code in the target (CS-332 becomes CS), 2) the building's department, 3) none.
async function resolveDepartmentId(db, target, building) {
  const match = /^\s*([A-Za-z]{2,5})[-\s]?\d{2,4}/.exec(target)

  if (match) {
    const result = await db.query('SELECT id FROM departments WHERE code = $1', [match[1].toUpperCase()])
    if (result.rowCount > 0) return result.rows[0].id
  }

  if (building && building.department_id) {
    return building.department_id
  }

  return null
}

function holdReasonFor(words) {
  return `Contains banned word: ${words.join(', ')}`
}

// Finds the caller's own post and checks the edit window. Others' posts look like they do not exist.
async function loadEditablePost(postId, authorHash) {
  const result = await pool.query(
    `SELECT id, status, hold_reason, content, target, rating, building_id, department_id,
            sentiment_label, sentiment_score,
            (editable_until <= NOW()) AS window_closed
     FROM posts
     WHERE id = $1 AND author_hash = $2 AND status IN ('published', 'held')`,
    [postId, authorHash]
  )

  if (result.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }

  const post = result.rows[0]

  if (post.window_closed) {
    throw new AppError(
      403,
      'EDIT_WINDOW_CLOSED',
      `You can only change a post within ${config.editWindowMinutes} minutes of posting.`
    )
  }

  return post
}

// ---------------------------------------------------------------
// Feed (H9). GET /api/posts and GET /api/posts/:id are public, so visitors and guests can browse.
// Only published posts are ever returned, and author_hash is never selected.
// ---------------------------------------------------------------
const SENTIMENTS = ['positive', 'neutral', 'negative']
const SORTS = ['newest', 'oldest', 'top']
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/
const MAX_INT = 2147483647

const feedSchema = z.object({
  q: z.string().min(2).max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  sentiment: z.enum(SENTIMENTS).optional(),
  buildingId: z.string().regex(UUID_PATTERN).optional(),
  sort: z.enum(SORTS).default('newest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(500).optional()
})

// Empty values (for example ?q=&category=) are treated as "not set".
function parseFeedQuery(query) {
  const raw = {}

  for (const [key, value] of Object.entries(query || {})) {
    const text = typeof value === 'string' ? (key === 'q' ? cleanText(value) : value.trim()) : value

    if (text !== '') {
      raw[key] = text
    }
  }

  return validate(feedSchema, raw)
}

// The cursor is the sort position of the last row, packed as opaque text. The timestamp is kept as
// PostgreSQL text so microseconds survive the round trip (a JavaScript Date would round them).
function encodeCursor(sort, row) {
  const payload = { s: sort, t: row.cursor_ts, i: row.id }

  if (sort === 'top') {
    payload.u = row.upvotes
  }

  return Buffer.from(JSON.stringify(payload)).toString('base64url')
}

function decodeCursor(text, sort) {
  const invalid = () =>
    new AppError(400, 'INVALID_CURSOR', 'This page link is not valid. Please reload the feed.', {
      field: 'cursor'
    })

  let payload

  try {
    payload = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))
  } catch {
    throw invalid()
  }

  const valid =
    payload &&
    typeof payload === 'object' &&
    payload.s === sort &&
    typeof payload.t === 'string' &&
    TIMESTAMP_PATTERN.test(payload.t) &&
    typeof payload.i === 'string' &&
    UUID_PATTERN.test(payload.i) &&
    (sort !== 'top' || (Number.isInteger(payload.u) && payload.u >= 0 && payload.u <= MAX_INT))

  if (!valid) {
    throw invalid()
  }

  return payload
}

// What a feed card needs. The me-too count is counted from post_votes only for the rows that are returned.
const FEED_SELECT = `
  SELECT p.id, p.category, p.target, p.rating, p.content, p.sentiment_label,
         p.floor, p.room, p.building_id, b.name AS building_name,
         p.created_at, p.created_at::text AS cursor_ts, u.upvotes
  FROM posts p
  LEFT JOIN buildings b ON b.id = p.building_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS upvotes FROM post_votes v WHERE v.post_id = p.id
  ) u ON TRUE`

function formatFeedPost(row) {
  return {
    id: row.id,
    category: row.category,
    target: row.target,
    rating: row.rating,
    content: row.content,
    sentiment: row.sentiment_label,
    upvotes: row.upvotes,
    buildingId: row.building_id,
    buildingName: row.building_name,
    floor: row.floor,
    room: row.room,
    createdAt: row.created_at
  }
}

// ---------------------------------------------------------------
// GET /api/posts  (public feed)
// Query: q, category, sentiment, buildingId, sort (newest | oldest | top), limit (1-50), cursor
// Pagination is keyset based: the next page starts after the last row of this page, so it stays fast
// and stable even when new posts arrive while someone is scrolling.
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const query = parseFeedQuery(req.query)
  const cursor = query.cursor ? decodeCursor(query.cursor, query.sort) : null

  const params = []
  const add = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  const where = [`p.status = 'published'`]

  if (query.category) where.push(`p.category = ${add(query.category)}`)
  if (query.sentiment) where.push(`p.sentiment_label = ${add(query.sentiment)}`)
  if (query.buildingId) where.push(`p.building_id = ${add(query.buildingId)}`)

  if (query.q) {
    // Escape LIKE wildcards so a search for 50% or a_b is treated as plain text
    const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`
    const ref = add(pattern)
    where.push(`(p.content ILIKE ${ref} OR p.target ILIKE ${ref})`)
  }

  let orderBy

  if (query.sort === 'oldest') {
    orderBy = 'p.created_at ASC, p.id ASC'

    if (cursor) {
      where.push(`(p.created_at, p.id) > (${add(cursor.t)}::timestamptz, ${add(cursor.i)}::uuid)`)
    }
  } else if (query.sort === 'top') {
    orderBy = 'u.upvotes DESC, p.created_at DESC, p.id DESC'

    if (cursor) {
      where.push(
        `(u.upvotes, p.created_at, p.id) < (${add(cursor.u)}::int, ${add(cursor.t)}::timestamptz, ${add(cursor.i)}::uuid)`
      )
    }
  } else {
    orderBy = 'p.created_at DESC, p.id DESC'

    if (cursor) {
      where.push(`(p.created_at, p.id) < (${add(cursor.t)}::timestamptz, ${add(cursor.i)}::uuid)`)
    }
  }

  // One extra row tells us whether another page exists
  const limitRef = add(query.limit + 1)

  const result = await pool.query(
    `${FEED_SELECT}
     WHERE ${where.join(' AND ')}
     ORDER BY ${orderBy}
     LIMIT ${limitRef}`,
    params
  )

  const hasMore = result.rows.length > query.limit
  const rows = hasMore ? result.rows.slice(0, query.limit) : result.rows

  return res.json({
    posts: rows.map(formatFeedPost),
    hasMore,
    nextCursor: hasMore ? encodeCursor(query.sort, rows[rows.length - 1]) : null
  })
})

// ---------------------------------------------------------------
// GET /api/posts/:id  (public, published posts only)
// H12 note: when you add GET /api/posts/mine, register it ABOVE this route.
// ---------------------------------------------------------------
router.get('/:id', async (req, res) => {
  assertPostId(req.params.id)

  const result = await pool.query(`${FEED_SELECT} WHERE p.id = $1 AND p.status = 'published'`, [
    req.params.id
  ])

  if (result.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }

  return res.json({ post: formatFeedPost(result.rows[0]) })
})

// ---------------------------------------------------------------
// POST /api/posts  (create)
// ---------------------------------------------------------------
router.post('/', guards, async (req, res) => {
  const data = parseBody(createSchema, req.body)

  // Mask personal details before anything is saved (FR7)
  const maskedContent = maskPersonalDetails(data.content)
  const maskedTarget = maskPersonalDetails(data.target)

  if (maskedContent.text.length > 1000) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Your feedback is too long once personal details are hidden. Please shorten it.',
      { field: 'content' }
    )
  }

  // Banned words hold the post for moderation (FR8)
  const bannedWords = findBannedWords(`${maskedContent.text} ${maskedTarget.text}`)
  const isHeld = bannedWords.length > 0

  // Sentiment (FR9). Scored before the transaction opens. It never throws:
  // on any problem it returns neutral, so scoring can never block a post.
  const sentiment = scorePost({ content: maskedContent.text, rating: data.rating })

  const client = await pool.connect()
  let post

  try {
    await client.query('BEGIN')

    // One post at a time per pseudonym, so parallel requests cannot beat the limit
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [req.authorHash])

    // 5 posts per hour per pseudonym, counted from the database (deleted posts count too)
    const recent = await client.query(
      `SELECT COUNT(*)::int AS total,
              GREATEST(0, CEIL(EXTRACT(EPOCH FROM (MIN(created_at) + INTERVAL '1 hour' - NOW()))))::int AS retry_after
       FROM posts
       WHERE author_hash = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [req.authorHash]
    )

    if (recent.rows[0].total >= config.postsPerHour) {
      const retryAfter = recent.rows[0].retry_after || 60
      const minutes = Math.max(1, Math.ceil(retryAfter / 60))

      throw new AppError(
        429,
        'POST_RATE_LIMIT',
        `You can post ${config.postsPerHour} times per hour. Please try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        { retryAfterSeconds: retryAfter }
      )
    }

    // Duplicate detection: a near-identical post from the same pseudonym in 24 hours
    const duplicate = await client.query(
      `SELECT 1
       FROM posts
       WHERE author_hash = $1
         AND status <> 'deleted'
         AND created_at > NOW() - INTERVAL '24 hours'
         AND similarity(content, $2) >= $3::real
       LIMIT 1`,
      [req.authorHash, maskedContent.text, config.duplicateSimilarity]
    )

    if (duplicate.rowCount > 0) {
      throw new AppError(
        409,
        'DUPLICATE_POST',
        'You already posted something almost identical in the last 24 hours.'
      )
    }

    // Optional building
    let building = null

    if (data.buildingId) {
      const found = await client.query('SELECT id, department_id FROM buildings WHERE id = $1', [
        data.buildingId
      ])

      if (found.rowCount === 0) {
        throw new AppError(400, 'INVALID_BUILDING', 'Choose a valid building.', { field: 'buildingId' })
      }

      building = found.rows[0]
    }

    const departmentId = await resolveDepartmentId(client, maskedTarget.text, building)

    const inserted = await client.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, status, hold_reason,
          sentiment_label, sentiment_score,
          department_id, building_id, floor, room, editable_until)
       VALUES
         ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW() + ($14::int * INTERVAL '1 minute'))
       RETURNING ${RETURNING_COLUMNS}`,
      [
        req.authorHash,
        data.category,
        maskedTarget.text,
        data.rating,
        maskedContent.text,
        isHeld ? 'held' : 'published',
        isHeld ? holdReasonFor(bannedWords) : null,
        sentiment.label,
        sentiment.score,
        departmentId,
        building ? building.id : null,
        data.floor || null,
        data.room || null,
        config.editWindowMinutes
      ]
    )

    post = inserted.rows[0]
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  const wasMasked = maskedContent.masked || maskedTarget.masked

  let message = 'Your post is live.'

  if (isHeld) {
    message = 'Your post is held for review. A moderator will check it before it appears.'
  } else if (wasMasked) {
    message = 'Your post is live. We hid some personal details automatically.'
  }

  return res.status(201).json({ message, masked: wasMasked, post: formatPost(post) })
})

// ---------------------------------------------------------------
// PATCH /api/posts/:id  (edit within the window)
// ---------------------------------------------------------------
router.patch('/:id', guards, async (req, res) => {
  assertPostId(req.params.id)

  const data = parseBody(editSchema, req.body)
  const post = await loadEditablePost(req.params.id, req.authorHash)

  const maskedTarget = data.target !== undefined ? maskPersonalDetails(data.target) : null
  const maskedContent = data.content !== undefined ? maskPersonalDetails(data.content) : null

  const nextTarget = maskedTarget ? maskedTarget.text : post.target
  const nextContent = maskedContent ? maskedContent.text : post.content
  const nextRating = data.rating !== undefined ? data.rating : post.rating

  if (nextContent.length > 1000) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Your feedback is too long once personal details are hidden. Please shorten it.',
      { field: 'content' }
    )
  }

  // An edit that adds a banned word sends the post back to moderation. A held post stays held.
  let status = post.status
  let holdReason = post.hold_reason
  const bannedWords = findBannedWords(`${nextContent} ${nextTarget}`)

  if (bannedWords.length > 0) {
    status = 'held'
    holdReason = holdReasonFor(bannedWords)
  }

  // Rescore only when the text or the rating changed. A target-only edit keeps the old sentiment.
  let sentimentLabel = post.sentiment_label
  let sentimentScore = post.sentiment_score

  if (data.content !== undefined || data.rating !== undefined) {
    const rescored = scorePost({ content: nextContent, rating: nextRating })
    sentimentLabel = rescored.label
    sentimentScore = rescored.score
  }

  // If the target changed, work out the department again
  let departmentId = post.department_id

  if (data.target !== undefined) {
    let building = null

    if (post.building_id) {
      const found = await pool.query('SELECT department_id FROM buildings WHERE id = $1', [
        post.building_id
      ])
      building = found.rows[0] || null
    }

    departmentId = await resolveDepartmentId(pool, nextTarget, building)
  }

  const updated = await pool.query(
    `UPDATE posts
     SET target = $1, rating = $2, content = $3, status = $4, hold_reason = $5, department_id = $6,
         sentiment_label = $7, sentiment_score = $8
     WHERE id = $9 AND author_hash = $10
       AND status IN ('published', 'held')
       AND editable_until > NOW()
     RETURNING ${RETURNING_COLUMNS}`,
    [
      nextTarget,
      nextRating,
      nextContent,
      status,
      holdReason,
      departmentId,
      sentimentLabel,
      sentimentScore,
      post.id,
      req.authorHash
    ]
  )

  if (updated.rowCount === 0) {
    throw new AppError(
      403,
      'EDIT_WINDOW_CLOSED',
      `You can only change a post within ${config.editWindowMinutes} minutes of posting.`
    )
  }

  const wasMasked = Boolean((maskedContent && maskedContent.masked) || (maskedTarget && maskedTarget.masked))

  let message = 'Your post was updated.'

  if (status === 'held' && post.status !== 'held') {
    message = 'Your post was updated and is now held for review.'
  } else if (wasMasked) {
    message = 'Your post was updated. We hid some personal details automatically.'
  }

  return res.json({ message, masked: wasMasked, post: formatPost(updated.rows[0]) })
})

// ---------------------------------------------------------------
// DELETE /api/posts/:id  (soft delete within the window)
// The text is blanked, the status becomes 'deleted', and the row still counts toward the hourly limit.
// ---------------------------------------------------------------
router.delete('/:id', guards, async (req, res) => {
  assertPostId(req.params.id)

  const post = await loadEditablePost(req.params.id, req.authorHash)

  const result = await pool.query(
    `UPDATE posts
     SET status = 'deleted', content = '', hold_reason = NULL
     WHERE id = $1 AND author_hash = $2
       AND status IN ('published', 'held')
       AND editable_until > NOW()
     RETURNING id`,
    [post.id, req.authorHash]
  )

  if (result.rowCount === 0) {
    throw new AppError(
      403,
      'EDIT_WINDOW_CLOSED',
      `You can only change a post within ${config.editWindowMinutes} minutes of posting.`
    )
  }

  return res.json({ message: 'Your post was deleted.' })
})

export default router