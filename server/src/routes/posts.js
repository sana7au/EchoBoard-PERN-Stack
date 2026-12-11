import { Router } from 'express'
import { z } from 'zod'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { Building, Department, Post, PostReport, PostVote } from '../db/models.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { attachViewer, checkNotBanned, requireAuth, requireStudent } from '../middleware/auth.js'
import { cleanText, findBannedWords, maskPersonalDetails } from '../utils/mask.js'
import { scorePost } from '../utils/sentiment.js'
import { queueClustering, refreshClustersOfPosts } from '../utils/clusterPost.js'
import { withLock } from '../utils/mutex.js'
import { similarity } from '../utils/trigram.js'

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
  cursor: 'This page link is not valid. Please reload the feed.',
  reason: 'Choose a reason for the report.',
  details: 'Details must be 300 characters or fewer. If you chose "Something else", please add a few words.'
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

  for (const key of ['target', 'content', 'floor', 'room', 'details']) {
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

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------

// The department the feedback is ABOUT. Never the author's own department (that would leak identity).
// 1) a course code in the target (CS-332 becomes CS), 2) the building's department, 3) none.
async function resolveDepartmentId(target, building) {
  const match = /^\s*([A-Za-z]{2,5})[-\s]?\d{2,4}/.exec(target)

  if (match) {
    const department = await Department.findOne({ attributes: ['id'], where: { code: match[1].toUpperCase() }, raw: true })
    if (department) return department.id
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
  const post = await Post.findOne({
    attributes: [
      'id', 'status', 'hold_reason', 'content', 'target', 'rating', 'building_id', 'department_id',
      'sentiment_label', 'sentiment_score', 'editable_until'
    ],
    where: { id: postId, author_hash: authorHash, status: { [Op.in]: ['published', 'held'] } },
    raw: true
  })

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }

  if (new Date(post.editable_until) <= new Date()) {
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
// Only published posts are ever returned, and author_hash is never sent out.
// ---------------------------------------------------------------
const SENTIMENTS = ['positive', 'neutral', 'negative']
const SORTS = ['newest', 'oldest', 'top']
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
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

// The cursor is the sort position of the last row, packed as opaque text. The timestamp is an ISO string:
// every created_at is written by the app with millisecond precision, so it survives the round trip exactly.
function encodeCursor(sort, row) {
  const payload = { s: sort, t: new Date(row.created_at).toISOString(), i: row.id }

  if (sort === 'top') {
    payload.u = row.upvote_count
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

// Which of these posts the signed-in viewer already supported or reported. Visitors have nothing marked.
// The hashes are only used inside these two lookups and are never sent to the client.
async function viewerMarks(viewer, rows) {
  const marks = { supported: new Set(), reported: new Set() }

  if (!viewer || rows.length === 0) return marks

  const ids = rows.map((row) => row.id)

  const [votes, reports] = await Promise.all([
    PostVote.findAll({ attributes: ['post_id'], where: { post_id: { [Op.in]: ids }, activity_hash: viewer.activityHash }, raw: true }),
    PostReport.findAll({ attributes: ['post_id'], where: { post_id: { [Op.in]: ids }, reporter_hash: viewer.authorHash }, raw: true })
  ])

  votes.forEach((row) => marks.supported.add(row.post_id))
  reports.forEach((row) => marks.reported.add(row.post_id))

  return marks
}

const FEED_COLUMNS = [
  'id', 'author_hash', 'category', 'target', 'rating', 'content', 'sentiment_label',
  'floor', 'room', 'building_id', 'created_at', 'upvote_count'
]

const withBuildingName = { model: Building, as: 'building', attributes: ['name'], required: false }

// What a feed card needs. mine / supported / reported are only ever true for the signed-in viewer
// (false for visitors), and author_hash is used only to work out "mine", never sent out.
function formatFeedPost(row, viewer, marks) {
  return {
    id: row.id,
    category: row.category,
    target: row.target,
    rating: row.rating,
    content: row.content,
    sentiment: row.sentiment_label,
    upvotes: row.upvote_count,
    supported: marks.supported.has(row.id),
    mine: Boolean(viewer) && row.author_hash === viewer.authorHash,
    reported: marks.reported.has(row.id),
    buildingId: row.building_id,
    buildingName: row.building ? row.building.name : null,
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
router.get('/', attachViewer, async (req, res) => {
  const query = parseFeedQuery(req.query)
  const cursor = query.cursor ? decodeCursor(query.cursor, query.sort) : null

  const conditions = [{ status: 'published' }]

  if (query.category) conditions.push({ category: query.category })
  if (query.sentiment) conditions.push({ sentiment_label: query.sentiment })
  if (query.buildingId) conditions.push({ building_id: query.buildingId })

  if (query.q) {
    // Escape LIKE wildcards so a search for 50% or a_b is treated as plain text
    const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`
    conditions.push({ [Op.or]: [{ content: { [Op.iLike]: pattern } }, { target: { [Op.iLike]: pattern } }] })
  }

  let order

  if (query.sort === 'oldest') {
    order = [['created_at', 'ASC'], ['id', 'ASC']]

    if (cursor) {
      const at = new Date(cursor.t)
      conditions.push({ [Op.or]: [{ created_at: { [Op.gt]: at } }, { created_at: at, id: { [Op.gt]: cursor.i } }] })
    }
  } else if (query.sort === 'top') {
    order = [['upvote_count', 'DESC'], ['created_at', 'DESC'], ['id', 'DESC']]

    if (cursor) {
      const at = new Date(cursor.t)
      conditions.push({
        [Op.or]: [
          { upvote_count: { [Op.lt]: cursor.u } },
          { upvote_count: cursor.u, created_at: { [Op.lt]: at } },
          { upvote_count: cursor.u, created_at: at, id: { [Op.lt]: cursor.i } }
        ]
      })
    }
  } else {
    order = [['created_at', 'DESC'], ['id', 'DESC']]

    if (cursor) {
      const at = new Date(cursor.t)
      conditions.push({ [Op.or]: [{ created_at: { [Op.lt]: at } }, { created_at: at, id: { [Op.lt]: cursor.i } }] })
    }
  }

  // One extra row tells us whether another page exists
  const found = await Post.findAll({
    attributes: FEED_COLUMNS,
    where: { [Op.and]: conditions },
    include: [withBuildingName],
    order,
    limit: query.limit + 1
  })

  const all = found.map((row) => row.get({ plain: true }))
  const hasMore = all.length > query.limit
  const rows = hasMore ? all.slice(0, query.limit) : all
  const marks = await viewerMarks(req.viewer, rows)

  return res.json({
    posts: rows.map((row) => formatFeedPost(row, req.viewer, marks)),
    hasMore,
    nextCursor: hasMore ? encodeCursor(query.sort, rows[rows.length - 1]) : null
  })
})

// ---------------------------------------------------------------
// GET /api/posts/mine  (the caller's own posts, for the My posts page)
// Registered ABOVE GET /:id, otherwise Express would read "mine" as an id.
// ---------------------------------------------------------------
router.get('/mine', guards, async (req, res) => {
  const found = await Post.findAll({
    attributes: [
      'id', 'category', 'target', 'rating', 'content', 'status', 'sentiment_label',
      'floor', 'room', 'building_id', 'created_at', 'editable_until', 'upvote_count'
    ],
    where: { author_hash: req.authorHash, status: { [Op.ne]: 'deleted' } },
    include: [withBuildingName],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: 100
  })

  const posts = found.map((instance) => {
    const row = instance.get({ plain: true })
    const secondsLeft = Math.max(0, Math.ceil((new Date(row.editable_until).getTime() - Date.now()) / 1000))

    return {
      id: row.id,
      category: row.category,
      target: row.target,
      rating: row.rating,
      content: row.content,
      status: row.status,
      sentiment: row.sentiment_label,
      upvotes: row.upvote_count,
      buildingId: row.building_id,
      buildingName: row.building ? row.building.name : null,
      floor: row.floor,
      room: row.room,
      createdAt: row.created_at,
      // Only live and held posts can still be changed
      secondsLeft: row.status === 'published' || row.status === 'held' ? secondsLeft : 0
    }
  })

  return res.json({ posts })
})

// ---------------------------------------------------------------
// GET /api/posts/:id  (public, published posts only)
// ---------------------------------------------------------------
router.get('/:id', attachViewer, async (req, res) => {
  assertPostId(req.params.id)

  const found = await Post.findOne({
    attributes: FEED_COLUMNS,
    where: { id: req.params.id, status: 'published' },
    include: [withBuildingName]
  })

  if (!found) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }

  const row = found.get({ plain: true })
  const marks = await viewerMarks(req.viewer, [row])

  return res.json({ post: formatFeedPost(row, req.viewer, marks) })
})

// ---------------------------------------------------------------
// POST /api/posts/:id/upvote  (me too, FR12)
// One me-too per person per post: the primary key (post_id, activity_hash) blocks a second one,
// even from two requests at the same moment.
// ---------------------------------------------------------------
async function loadPublishedPost(postId) {
  const post = await Post.findOne({ attributes: ['id', 'author_hash'], where: { id: postId, status: 'published' }, raw: true })

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Post not found.')
  }

  return post
}

router.post('/:id/upvote', guards, async (req, res) => {
  assertPostId(req.params.id)

  const post = await loadPublishedPost(req.params.id)

  if (post.author_hash === req.authorHash) {
    throw new AppError(403, 'OWN_POST', 'You cannot support your own post.')
  }

  let inserted = true

  try {
    // The vote and the stored me-too count change together, or not at all
    await sequelize.transaction(async (transaction) => {
      await PostVote.create({ post_id: post.id, activity_hash: req.activityHash }, { transaction })
      await Post.increment('upvote_count', { by: 1, where: { id: post.id }, transaction })
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      inserted = false
    } else if (error.name === 'SequelizeForeignKeyConstraintError') {
      // The post was deleted a moment ago
      throw new AppError(404, 'NOT_FOUND', 'Post not found.')
    } else {
      throw error
    }
  }

  const upvotes = await PostVote.count({ where: { post_id: post.id } })

  if (!inserted) {
    throw new AppError(409, 'ALREADY_SUPPORTED', 'You already said me too on this post.', { upvotes })
  }

  return res.status(201).json({ message: 'Me too counted.', supported: true, upvotes })
})

// ---------------------------------------------------------------
// POST /api/posts/:id/report  (FR13)
// One report per person per post: unique (post_id, reporter_hash). The reporter is only ever stored
// as the one-way author hash, and the moderator queue (H18) never shows it.
// ---------------------------------------------------------------
const REPORT_REASONS = {
  spam: 'Spam or advertising',
  hate: 'Hate speech or harassment',
  personal_info: 'Shows personal information',
  false_info: 'False or misleading',
  off_topic: 'Not about campus',
  other: 'Something else'
}

const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS)),
  details: z.string().max(300).optional()
})

router.post('/:id/report', guards, async (req, res) => {
  assertPostId(req.params.id)

  const data = parseBody(reportSchema, req.body)

  // Details can contain personal information too, so they are masked like any other text
  const details = data.details ? maskPersonalDetails(data.details).text.trim() : ''

  if (data.reason === 'other' && details.length < 5) {
    throw new AppError(400, 'VALIDATION_ERROR', FIELD_MESSAGES.details, { field: 'details' })
  }

  const post = await loadPublishedPost(req.params.id)

  if (post.author_hash === req.authorHash) {
    throw new AppError(403, 'OWN_POST', 'You cannot report your own post.')
  }

  const reason = details ? `${REPORT_REASONS[data.reason]} - ${details}` : REPORT_REASONS[data.reason]

  try {
    await PostReport.create({ post_id: post.id, reporter_hash: req.authorHash, reason })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(409, 'ALREADY_REPORTED', 'You already reported this post. A moderator will review it.')
    }
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      throw new AppError(404, 'NOT_FOUND', 'Post not found.')
    }
    throw error
  }

  return res.status(201).json({
    message: 'Thanks for the report. A moderator will review this post.',
    reported: true
  })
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

  // One post at a time per pseudonym, so parallel requests cannot beat the limit
  const post = await withLock(`post-author:${req.authorHash}`, () =>
    sequelize.transaction(async (transaction) => {
      // 5 posts per hour per pseudonym, counted from the database (deleted posts count too)
      const lastHour = await Post.findAll({
        attributes: ['created_at'],
        where: { author_hash: req.authorHash, created_at: { [Op.gt]: new Date(Date.now() - 60 * 60 * 1000) } },
        order: [['created_at', 'ASC']],
        raw: true,
        transaction
      })

      if (lastHour.length >= config.postsPerHour) {
        const retryAfter = Math.max(
          0,
          Math.ceil((new Date(lastHour[0].created_at).getTime() + 60 * 60 * 1000 - Date.now()) / 1000)
        ) || 60
        const minutes = Math.max(1, Math.ceil(retryAfter / 60))

        throw new AppError(
          429,
          'POST_RATE_LIMIT',
          `You can post ${config.postsPerHour} times per hour. Please try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          { retryAfterSeconds: retryAfter }
        )
      }

      // Duplicate detection: a near-identical post from the same pseudonym in 24 hours.
      // At most a few dozen rows can match (5 posts per hour), so the comparison is done in JavaScript.
      const earlier = await Post.findAll({
        attributes: ['content'],
        where: {
          author_hash: req.authorHash,
          status: { [Op.ne]: 'deleted' },
          created_at: { [Op.gt]: new Date(Date.now() - 24 * 60 * 60 * 1000) }
        },
        raw: true,
        transaction
      })

      if (earlier.some((row) => similarity(row.content, maskedContent.text) >= config.duplicateSimilarity)) {
        throw new AppError(
          409,
          'DUPLICATE_POST',
          'You already posted something almost identical in the last 24 hours.'
        )
      }

      // Optional building
      let building = null

      if (data.buildingId) {
        building = await Building.findByPk(data.buildingId, { attributes: ['id', 'department_id'], raw: true, transaction })

        if (!building) {
          throw new AppError(400, 'INVALID_BUILDING', 'Choose a valid building.', { field: 'buildingId' })
        }
      }

      const departmentId = await resolveDepartmentId(maskedTarget.text, building)

      const created = await Post.create(
        {
          author_hash: req.authorHash,
          category: data.category,
          target: maskedTarget.text,
          rating: data.rating,
          content: maskedContent.text,
          status: isHeld ? 'held' : 'published',
          hold_reason: isHeld ? holdReasonFor(bannedWords) : null,
          sentiment_label: sentiment.label,
          sentiment_score: sentiment.score,
          department_id: departmentId,
          building_id: building ? building.id : null,
          floor: data.floor || null,
          room: data.room || null,
          editable_until: new Date(Date.now() + config.editWindowMinutes * 60 * 1000)
        },
        { transaction }
      )

      return created.get({ plain: true })
    })
  )

  // The post is saved. Grouping it into an issue runs in the background (FR10).
  // It never blocks the answer, and if it fails the post stays unclustered and the retry job tries again.
  if (!isHeld) queueClustering(post.id)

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
      building = await Building.findByPk(post.building_id, { attributes: ['department_id'], raw: true })
    }

    departmentId = await resolveDepartmentId(nextTarget, building)
  }

  const [updatedCount, updatedRows] = await Post.update(
    {
      target: nextTarget,
      rating: nextRating,
      content: nextContent,
      status,
      hold_reason: holdReason,
      department_id: departmentId,
      sentiment_label: sentimentLabel,
      sentiment_score: sentimentScore
    },
    {
      where: {
        id: post.id,
        author_hash: req.authorHash,
        status: { [Op.in]: ['published', 'held'] },
        editable_until: { [Op.gt]: new Date() }
      },
      returning: true
    }
  )

  if (updatedCount === 0) {
    throw new AppError(
      403,
      'EDIT_WINDOW_CLOSED',
      `You can only change a post within ${config.editWindowMinutes} minutes of posting.`
    )
  }

  // An edit can change the sentiment, so the numbers of the issue this post belongs to are recalculated
  await refreshClustersOfPosts(undefined, [post.id])

  const wasMasked = Boolean((maskedContent && maskedContent.masked) || (maskedTarget && maskedTarget.masked))

  let message = 'Your post was updated.'

  if (status === 'held' && post.status !== 'held') {
    message = 'Your post was updated and is now held for review.'
  } else if (wasMasked) {
    message = 'Your post was updated. We hid some personal details automatically.'
  }

  return res.json({ message, masked: wasMasked, post: formatPost(updatedRows[0].get({ plain: true })) })
})

// ---------------------------------------------------------------
// DELETE /api/posts/:id  (soft delete within the window)
// The text is blanked, the status becomes 'deleted', and the row still counts toward the hourly limit.
// ---------------------------------------------------------------
router.delete('/:id', guards, async (req, res) => {
  assertPostId(req.params.id)

  const post = await loadEditablePost(req.params.id, req.authorHash)

  const [deletedCount] = await Post.update(
    { status: 'deleted', content: '', hold_reason: null },
    {
      where: {
        id: post.id,
        author_hash: req.authorHash,
        status: { [Op.in]: ['published', 'held'] },
        editable_until: { [Op.gt]: new Date() }
      }
    }
  )

  if (deletedCount === 0) {
    throw new AppError(
      403,
      'EDIT_WINDOW_CLOSED',
      `You can only change a post within ${config.editWindowMinutes} minutes of posting.`
    )
  }

  // The deleted post no longer counts in its issue
  await refreshClustersOfPosts(undefined, [post.id])

  return res.json({ message: 'Your post was deleted.' })
})

export default router