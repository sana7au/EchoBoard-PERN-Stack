import { Router } from 'express'
import { Op, fn, col } from 'sequelize'
import { Building, Cluster, Department, Post } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { hasMapFilters, parseMapFilters, postFilter } from '../utils/mapFilters.js'

const router = Router()

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The same thresholds as the sentiment module (utils/sentiment.js)
const POSITIVE_AT = 0.2
const NEGATIVE_AT = -0.2

const SNIPPET_LENGTH = 140
const RECENT_LIMIT = 5

// The map never receives more than this many pins in one request (plan: capped at 500)
const PIN_LIMIT = 500

// ---------------------------------------------------------------
// Buildings with the numbers of their PUBLISHED posts (held, rejected and deleted never count).
// The map filters (category, sentiment, status, dates) narrow the posts that are counted, so the numbers follow
// the filters. No author column is read anywhere in this file.
// ---------------------------------------------------------------

// Counts per building: one grouped query over the posts of the given buildings
async function statsFor(buildingIds, filters) {
  const stats = new Map(buildingIds.map((id) => [id, { posts: 0, positive: 0, neutral: 0, negative: 0, sum: 0 }]))

  if (buildingIds.length === 0) return stats

  const { where, include } = postFilter(filters)

  const grouped = await Post.findAll({
    attributes: [
      'building_id',
      'sentiment_label',
      [fn('COUNT', col('posts.id')), 'total'],
      [fn('SUM', col('posts.sentiment_score')), 'score_sum']
    ],
    where: { status: 'published', building_id: { [Op.in]: buildingIds }, ...where },
    include,
    group: ['posts.building_id', 'posts.sentiment_label'],
    raw: true
  })

  for (const row of grouped) {
    const entry = stats.get(row.building_id)
    const total = Number(row.total)

    entry.posts += total
    entry[row.sentiment_label] += total
    entry.sum += Number(row.score_sum)
  }

  return stats
}

// Buildings in the flat shape formatBuilding reads. onlyMatching drops buildings without a matching post.
async function loadBuildings({ where = {}, filters, onlyMatching = false }) {
  const buildings = await Building.findAll({
    attributes: ['id', 'code', 'name', 'latitude', 'longitude', 'department_id'],
    where,
    include: [{ model: Department, as: 'department', attributes: ['id', 'code', 'name'], required: false }],
    order: [['name', 'ASC']]
  })

  const stats = await statsFor(
    buildings.map((building) => building.id),
    filters
  )

  const rows = buildings.map((instance) => {
    const building = instance.get({ plain: true })
    const entry = stats.get(building.id)

    return {
      id: building.id,
      code: building.code,
      name: building.name,
      latitude: building.latitude,
      longitude: building.longitude,
      department_id: building.department ? building.department.id : null,
      department_code: building.department ? building.department.code : null,
      department_name: building.department ? building.department.name : null,
      posts: entry.posts,
      positive: entry.positive,
      neutral: entry.neutral,
      negative: entry.negative,
      avg_score: entry.posts > 0 ? entry.sum / entry.posts : null
    }
  })

  return onlyMatching ? rows.filter((row) => row.posts > 0) : rows
}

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
// Every building with its coordinates, department and feedback numbers, A to Z (no filters).
// The post form only needs id and name, and those are still in every row.
// ---------------------------------------------------------------
router.get('/buildings', async (req, res) => {
  const rows = await loadBuildings({ filters: parseMapFilters({}) })

  return res.json({ buildings: rows.map(formatBuilding) })
})

// ---------------------------------------------------------------
// GET /api/map/pins?south=..&west=..&north=..&east=..&category=&sentiment=&status=&from=&to=   (public)
// Only the buildings inside the visible area of the map, at most PIN_LIMIT of them.
// The answer has the same shape as the building list rows, so the map and the list agree.
//   With no filter every building in view is returned, also the ones without feedback.
//   With a filter only buildings that have at least one MATCHING post are returned, and their numbers
//   count only the matching posts.
//   truncated: true when more buildings were inside the area than the cap allows (the map says "zoom in")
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

  const filters = parseMapFilters(req.query)
  const filtered = hasMapFilters(filters)

  const rows = await loadBuildings({
    where: { latitude: { [Op.between]: [south, north] }, longitude: { [Op.between]: [west, east] } },
    filters,
    onlyMatching: filtered
  })

  // One extra row tells us whether the cap cut something off
  const truncated = rows.length > PIN_LIMIT
  const pins = truncated ? rows.slice(0, PIN_LIMIT) : rows

  return res.json({ pins: pins.map(formatBuilding), truncated, limit: PIN_LIMIT, filtered })
})

// ---------------------------------------------------------------
// GET /api/buildings/:id/summary?category=&sentiment=&status=&from=&to=   (public)
// The building panel: the building, the split of its feedback by sentiment, its most common complaint,
// its busiest category and its latest feedback. Every number follows the same filters as the pins.
//   topComplaint: the target (for example "Wi-Fi") named most often in NEGATIVE matching posts, or null
//   topCategory:  the category with the most matching posts, or null
//   recent:       the newest matching posts (text cut to 140 characters)
// ---------------------------------------------------------------
router.get('/buildings/:id/summary', async (req, res) => {
  const { id } = req.params

  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Building not found.')
  }

  const filters = parseMapFilters(req.query)
  const { where: filterWhere, include } = postFilter(filters)

  // The building's published posts that match the filters (the filter conditions are added with AND)
  const matching = (extra = {}) => ({
    [Op.and]: [{ building_id: id, status: 'published', ...extra }, filterWhere]
  })

  const [rows, complaint, category, recent, open, resolved] = await Promise.all([
    loadBuildings({ where: { id }, filters }),
    Post.findAll({
      attributes: [
        [fn('MIN', col('posts.target')), 'target'],
        [fn('COUNT', col('posts.id')), 'reports']
      ],
      where: matching({ sentiment_label: 'negative' }),
      include,
      group: [fn('LOWER', col('posts.target'))],
      order: [[fn('COUNT', col('posts.id')), 'DESC'], [fn('MIN', col('posts.target')), 'ASC']],
      limit: 1,
      raw: true
    }),
    Post.findAll({
      attributes: ['category', [fn('COUNT', col('posts.id')), 'posts']],
      where: matching(),
      include,
      group: ['posts.category'],
      order: [[fn('COUNT', col('posts.id')), 'DESC'], ['category', 'ASC']],
      limit: 1,
      raw: true
    }),
    Post.findAll({
      attributes: ['id', 'target', 'category', 'rating', 'sentiment_label', 'created_at', 'content'],
      where: matching(),
      include,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: RECENT_LIMIT,
      raw: true
    }),
    // Issues of this building. These counts are not narrowed by the filters: they are the building's issues.
    Cluster.count({ where: { building_id: id, status: { [Op.ne]: 'resolved' } } }),
    Cluster.count({ where: { building_id: id, status: 'resolved' } })
  ])

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Building not found.')
  }

  return res.json({
    building: formatBuilding(rows[0]),
    filters,
    topComplaint: complaint.length > 0 ? { target: complaint[0].target, reports: Number(complaint[0].reports) } : null,
    topCategory: category.length > 0 ? { category: category[0].category, posts: Number(category[0].posts) } : null,
    issues: { open, resolved },
    recent: recent.map((row) => ({
      id: row.id,
      target: row.target,
      category: row.category,
      rating: row.rating,
      sentiment: row.sentiment_label,
      snippet: row.content.slice(0, SNIPPET_LENGTH),
      truncated: row.content.length > SNIPPET_LENGTH,
      createdAt: row.created_at
    }))
  })
})

export default router