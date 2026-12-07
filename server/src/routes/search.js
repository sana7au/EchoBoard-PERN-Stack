import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'
import { EFFECTIVE_STATUS } from '../utils/pollResults.js'

const router = Router()

const MIN_LENGTH = 2
const MAX_LENGTH = 100
const PER_GROUP = 5
const SNIPPET_LENGTH = 140

// Search is public (visitors can browse everything), so it gets its own limit: 60 searches a minute per IP
const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many searches. Please wait a moment and try again.' }
    })
  }
})

router.use(searchLimiter)

// A search for 50% must not act as a wildcard
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&')
}

// ---------------------------------------------------------------
// GET /api/search?q=library
// One search box for the whole site. Returns up to 5 matches in each group:
//   posts      published feedback only (held, rejected and deleted posts never show). No author, hash or user id.
//   issues     grouped complaints, found by title, target or building name
//   polls      found by question
//   buildings  found by name or code
// The trigram indexes on posts keep the text search fast. Every query uses parameters only.
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const text = typeof req.query.q === 'string' ? req.query.q.trim().replace(/\s+/g, ' ') : ''

  if (text.length < MIN_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', `Type at least ${MIN_LENGTH} characters to search.`, { field: 'q' })
  }

  if (text.length > MAX_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', `Search text must be ${MAX_LENGTH} characters or fewer.`, { field: 'q' })
  }

  const like = `%${escapeLike(text)}%`

  const [posts, issues, polls, buildings] = await Promise.all([
    pool.query(
      `SELECT p.id, p.category, p.target, p.sentiment_label, LEFT(p.content, ${SNIPPET_LENGTH}) AS snippet, p.created_at
       FROM posts p
       WHERE p.status = 'published' AND (p.content ILIKE $1 OR p.target ILIKE $1)
       ORDER BY (p.target ILIKE $1) DESC, p.created_at DESC, p.id DESC
       LIMIT $2`,
      [like, PER_GROUP]
    ),

    pool.query(
      `SELECT c.id, c.title, c.status, c.category, b.name AS building_name
       FROM clusters c
       LEFT JOIN buildings b ON b.id = c.building_id
       WHERE c.title ILIKE $1 OR c.target ILIKE $1 OR b.name ILIKE $1
       ORDER BY c.updated_at DESC, c.id DESC
       LIMIT $2`,
      [like, PER_GROUP]
    ),

    pool.query(
      `SELECT p.id, p.question, ${EFFECTIVE_STATUS} AS effective_status
       FROM polls p
       WHERE p.question ILIKE $1
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $2`,
      [like, PER_GROUP]
    ),

    pool.query(
      `SELECT b.id, b.code, b.name
       FROM buildings b
       WHERE b.name ILIKE $1 OR b.code ILIKE $1
       ORDER BY b.name
       LIMIT $2`,
      [like, PER_GROUP]
    )
  ])

  const result = {
    query: text,
    posts: posts.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      sentiment: row.sentiment_label,
      snippet: row.snippet,
      createdAt: row.created_at
    })),
    issues: issues.rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      category: row.category,
      buildingName: row.building_name
    })),
    polls: polls.rows.map((row) => ({
      id: row.id,
      question: row.question,
      status: row.effective_status
    })),
    buildings: buildings.rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name
    }))
  }

  return res.json({
    ...result,
    total: result.posts.length + result.issues.length + result.polls.length + result.buildings.length
  })
})

export default router