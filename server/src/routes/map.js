import { Router } from 'express'
import pool from '../db/pool.js'
import { AppError } from '../middleware/errors.js'

const router = Router()

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The same thresholds as the sentiment module (utils/sentiment.js)
const POSITIVE_AT = 0.2
const NEGATIVE_AT = -0.2

const SNIPPET_LENGTH = 140
const RECENT_LIMIT = 5

// The map never receives more than this many pins in one request (plan: capped at 500)
const PIN_LIMIT = 500

// A building with its department and the numbers of its PUBLISHED posts (held, rejected and deleted never count).
// The lateral subquery uses the partial index on posts (building_id, created_at, id) WHERE status = 'published'.
// No author column is read anywhere in this file.
const BUILDING_SELECT = `
  SELECT b.id, b.code, b.name, b.latitude, b.longitude,
         d.id AS department_id, d.code AS department_code, d.name AS department_name,
         s.posts, s.positive, s.neutral, s.negative, s.avg_score
  FROM buildings b
  LEFT JOIN departments d ON d.id = b.department_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS posts,
           COUNT(*) FILTER (WHERE p.sentiment_label = 'positive')::int AS positive,
           COUNT(*) FILTER (WHERE p.sentiment_label = 'neutral')::int AS neutral,
           COUNT(*) FILTER (WHERE p.sentiment_label = 'negative')::int AS negative,
           AVG(p.sentiment_score) AS avg_score
    FROM posts p
    WHERE p.building_id = b.id AND p.status = 'published'
  ) s ON TRUE`

// The average label of a building. null while it has no feedback.
function sentimentFor(average) {
  if (average === null) return null
  if (average >= POSITIVE_AT) return 'positive'
  if (average <= NEGATIVE_AT) return 'negative'
  return 'neutral'
}

function formatBuilding(row) {
  const average = row.avg_score === null ? null : Math.round(row.avg_score * 1000) / 1000

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
    department: row.department_id
      ? { id: row.department_id, code: row.department_code, name: row.department_name }
      : null,
    stats: {
      posts: row.posts,
      positive: row.positive,
      neutral: row.neutral,
      negative: row.negative,
      avgSentiment: average,
      sentiment: sentimentFor(average)
    }
  }
}

// ---------------------------------------------------------------
// GET /api/buildings   (public)
// Every building with its coordinates, department and feedback numbers, A to Z.
// The post form only needs id and name, and those are still in every row.
// ---------------------------------------------------------------
router.get('/buildings', async (req, res) => {
  const result = await pool.query(`${BUILDING_SELECT} ORDER BY b.name ASC`)

  return res.json({ buildings: result.rows.map(formatBuilding) })
})

// ---------------------------------------------------------------
// GET /api/map/pins?south=..&west=..&north=..&east=..   (public, H20)
// Only the buildings inside the visible area of the map, at most PIN_LIMIT of them.
// The answer has the same shape as the building list rows, so the map and the list agree.
//   truncated: true when more buildings were inside the area than the cap allows (the map says "zoom in")
// H22 adds the filters (category, status, date range, sentiment) to this same request.
// ---------------------------------------------------------------
const BOUND_RULES = {
  south: { min: -90, max: 90 },
  north: { min: -90, max: 90 },
  west: { min: -180, max: 180 },
  east: { min: -180, max: 180 }
}

function readBound(query, field) {
  const { min, max } = BOUND_RULES[field]
  const text = typeof query[field] === 'string' ? query[field].trim() : ''
  const number = Number(text)

  // An empty text would turn into 0, so it is checked first
  if (text === '' || !Number.isFinite(number) || number < min || number > max) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a number from ${min} to ${max}.`, { field })
  }

  return number
}

router.get('/map/pins', async (req, res) => {
  const south = readBound(req.query, 'south')
  const west = readBound(req.query, 'west')
  const north = readBound(req.query, 'north')
  const east = readBound(req.query, 'east')

  if (south > north) {
    throw new AppError(400, 'VALIDATION_ERROR', 'south must not be larger than north.', { field: 'south' })
  }

  if (west > east) {
    throw new AppError(400, 'VALIDATION_ERROR', 'west must not be larger than east.', { field: 'west' })
  }

  // One extra row tells us whether the cap cut something off
  const result = await pool.query(
    `${BUILDING_SELECT}
     WHERE b.latitude BETWEEN $1 AND $2 AND b.longitude BETWEEN $3 AND $4
     ORDER BY b.name ASC
     LIMIT $5`,
    [south, north, west, east, PIN_LIMIT + 1]
  )

  const truncated = result.rows.length > PIN_LIMIT
  const rows = truncated ? result.rows.slice(0, PIN_LIMIT) : result.rows

  return res.json({ pins: rows.map(formatBuilding), truncated, limit: PIN_LIMIT })
})

// ---------------------------------------------------------------
// GET /api/buildings/:id/summary   (public)
// The building, the split of its feedback by sentiment, its most common complaint, its busiest category
// and its latest feedback.
//   topComplaint: the target (for example "Wi-Fi") named most often in NEGATIVE published posts, or null
//   topCategory:  the category with the most published posts, or null
//   recent:       the newest published posts (text cut to 140 characters)
// Open and resolved issue counts arrive in H25, when posts are grouped into issues.
// ---------------------------------------------------------------
router.get('/buildings/:id/summary', async (req, res) => {
  const { id } = req.params

  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Building not found.')
  }

  const [building, complaint, category, recent] = await Promise.all([
    pool.query(`${BUILDING_SELECT} WHERE b.id = $1`, [id]),
    pool.query(
      `SELECT MIN(target) AS target, COUNT(*)::int AS reports
       FROM posts
       WHERE building_id = $1 AND status = 'published' AND sentiment_label = 'negative'
       GROUP BY LOWER(target)
       ORDER BY reports DESC, MIN(target) ASC
       LIMIT 1`,
      [id]
    ),
    pool.query(
      `SELECT category, COUNT(*)::int AS posts
       FROM posts
       WHERE building_id = $1 AND status = 'published'
       GROUP BY category
       ORDER BY posts DESC, category ASC
       LIMIT 1`,
      [id]
    ),
    pool.query(
      `SELECT id, target, category, rating, sentiment_label, created_at,
              LEFT(content, ${SNIPPET_LENGTH}) AS snippet,
              CHAR_LENGTH(content) > ${SNIPPET_LENGTH} AS truncated
       FROM posts
       WHERE building_id = $1 AND status = 'published'
       ORDER BY created_at DESC, id DESC
       LIMIT ${RECENT_LIMIT}`,
      [id]
    )
  ])

  if (building.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Building not found.')
  }

  return res.json({
    building: formatBuilding(building.rows[0]),
    topComplaint: complaint.rowCount > 0 ? { target: complaint.rows[0].target, reports: complaint.rows[0].reports } : null,
    topCategory: category.rowCount > 0 ? { category: category.rows[0].category, posts: category.rows[0].posts } : null,
    recent: recent.rows.map((row) => ({
      id: row.id,
      target: row.target,
      category: row.category,
      rating: row.rating,
      sentiment: row.sentiment_label,
      snippet: row.snippet,
      truncated: row.truncated,
      createdAt: row.created_at
    }))
  })
})

export default router