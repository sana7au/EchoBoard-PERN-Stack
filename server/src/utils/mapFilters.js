import { Op } from 'sequelize'
import { Cluster } from '../db/models.js'
import { AppError } from '../middleware/errors.js'

// The filters of the campus map (FR36), shared by GET /api/map/pins and GET /api/buildings/:id/summary.
// Both read the same published posts and apply the same rules here, so the pins and the building panel
// always agree (and agree with the feed).

export const MAP_CATEGORIES = ['course', 'facility', 'event', 'faculty', 'other']
export const MAP_SENTIMENTS = ['positive', 'neutral', 'negative']
export const MAP_STATUSES = ['open', 'acknowledged', 'in_progress', 'resolved']

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function readText(query, field) {
  const value = query[field]
  return typeof value === 'string' ? value.trim() : ''
}

// A calendar date such as 2026-11-21. 2026-13-40 and 2026-02-31 are refused.
export function readDate(query, field) {
  const text = readText(query, field)

  if (text === '') return null

  const parsed = new Date(`${text}T00:00:00Z`)
  const real = DATE_PATTERN.test(text) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text

  if (!real) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a real date such as 2026-11-21.`, { field })
  }

  return text
}

// Empty values mean "not set". Returns { category, sentiment, status, from, to } with null for anything not set.
export function parseMapFilters(query) {
  const category = readText(query, 'category')
  const sentiment = readText(query, 'sentiment')
  const status = readText(query, 'status')

  if (category && !MAP_CATEGORIES.includes(category)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'category must be course, facility, event, faculty or other.', {
      field: 'category'
    })
  }

  if (sentiment && !MAP_SENTIMENTS.includes(sentiment)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'sentiment must be positive, neutral or negative.', {
      field: 'sentiment'
    })
  }

  if (status && !MAP_STATUSES.includes(status)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'status must be open, acknowledged, in_progress or resolved.', {
      field: 'status'
    })
  }

  const from = readDate(query, 'from')
  const to = readDate(query, 'to')

  // Both are plain ISO dates, so comparing the text compares the dates
  if (from && to && from > to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'from must not be later than to.', { field: 'from' })
  }

  return { category: category || null, sentiment: sentiment || null, status: status || null, from, to }
}

export function hasMapFilters(filters) {
  return Boolean(filters.category || filters.sentiment || filters.status || filters.from || filters.to)
}

// A calendar date such as 2026-11-21 as the start of that day in the server's own time zone
function startOfDay(text) {
  const [year, month, day] = text.split('-').map(Number)
  return new Date(year, month - 1, day)
}

// The filters as Sequelize options for a query on the posts model: { where, include }.
// Spread them into the query:  Post.findAll({ where: { status: 'published', ...where }, include, ... })
//
// status keeps only posts that belong to an issue with that status (posts in no issue are left out), which is
// an inner join to the issue. Dates follow the time zone of the server: "from" starts at midnight of that day
// and "to" includes the whole of that day.
export function postFilter(filters) {
  const where = {}
  const include = []

  if (filters.category) where.category = filters.category
  if (filters.sentiment) where.sentiment_label = filters.sentiment

  if (filters.status) {
    include.push({ model: Cluster, as: 'cluster', attributes: [], required: true, where: { status: filters.status } })
  }

  if (filters.from || filters.to) {
    where.created_at = {}

    if (filters.from) where.created_at[Op.gte] = startOfDay(filters.from)

    if (filters.to) {
      const end = startOfDay(filters.to)
      end.setDate(end.getDate() + 1)
      where.created_at[Op.lt] = end
    }
  }

  return { where, include }
}