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

// The SQL conditions for posts that use the alias p, each one starting with AND.
// firstParam is the number of the first $ placeholder this clause may use.
// Returns { clause, params }: add params to the query values, right after the ones before firstParam.
//
// status keeps only posts that belong to an issue with that status (posts in no issue are left out).
// Dates follow the time zone of the database server: "from" starts at midnight of that day and "to" includes
// the whole of that day.
export function postFilterClause(filters, firstParam) {
  const params = []

  const add = (value) => {
    params.push(value)
    return `$${firstParam + params.length - 1}`
  }

  let clause = ''

  if (filters.category) clause += ` AND p.category = ${add(filters.category)}`
  if (filters.sentiment) clause += ` AND p.sentiment_label = ${add(filters.sentiment)}`
  if (filters.status) {
    clause += ` AND p.cluster_id IN (SELECT c.id FROM clusters c WHERE c.status = ${add(filters.status)})`
  }
  if (filters.from) clause += ` AND p.created_at >= ${add(filters.from)}::date`
  if (filters.to) clause += ` AND p.created_at < (${add(filters.to)}::date + 1)`

  return { clause, params }
}