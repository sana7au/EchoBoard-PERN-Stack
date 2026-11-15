import { Router } from 'express'
import { z } from 'zod'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { checkNotBanned, requireAuth, requireStudent } from '../middleware/auth.js'
import { cleanText, findBannedWords, maskPersonalDetails } from '../utils/mask.js'
import { scorePost } from '../utils/sentiment.js'

const router = Router()

// Every post route needs: signed in, student or staff, and not banned.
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
  room: 'Room must be 30 characters or fewer.'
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

  const result = schema.safeParse(raw)

  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path[0]
    const message = FIELD_MESSAGES[field] || issue.message || 'Invalid request.'
    throw new AppError(400, 'VALIDATION_ERROR', message, field ? { field } : {})
  }

  return result.data
}

function assertPostId(id) {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }
}

// What the client receives. Never includes author_hash.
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