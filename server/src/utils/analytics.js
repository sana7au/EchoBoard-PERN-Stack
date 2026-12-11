import { Op } from 'sequelize'
import { Cluster } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { MAP_CATEGORIES, MAP_SENTIMENTS, readDate, readText } from './mapFilters.js'
import { dayAfter, startOfDay } from './weeks.js'

// Shared by the analytics endpoints (H31), the heatmap (H32) and the exports (H35).
// One place for the filters (FR17) and for the definition of "an issue in scope", so every chart and every
// export counts the same way.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The same thresholds as the sentiment module, the map and the issue API
export const POSITIVE_AT = 0.2
export const NEGATIVE_AT = -0.2

export function sentimentLabel(average) {
  if (average === null || average === undefined) return null
  if (average >= POSITIVE_AT) return 'positive'
  if (average <= NEGATIVE_AT) return 'negative'
  return 'neutral'
}

// Reads ?category=&sentiment=&departmentId=&from=&to=. Empty values mean "not set".
// Returns { category, sentiment, departmentId, from, to } with null for anything not set.
export function parseAnalyticsFilters(query) {
  const category = readText(query, 'category')
  const sentiment = readText(query, 'sentiment')
  const departmentId = readText(query, 'departmentId')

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

  if (departmentId && !UUID_PATTERN.test(departmentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid department.', { field: 'departmentId' })
  }

  const from = readDate(query, 'from')
  const to = readDate(query, 'to')

  // Both are plain ISO dates, so comparing the text compares the dates
  if (from && to && from > to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'from must not be later than to.', { field: 'from' })
  }

  return {
    category: category || null,
    sentiment: sentiment || null,
    departmentId: departmentId || null,
    from,
    to
  }
}

// A date range as a Sequelize condition. "from" starts at midnight of that day and "to" includes the whole day.
function dateRange(filters) {
  const range = {}

  if (filters.from) range[Op.gte] = startOfDay(filters.from)
  if (filters.to) range[Op.lt] = dayAfter(filters.to)

  return range
}

// The conditions for POSTS (the posts model) as a "where" object. Spread it next to status: 'published'.
// dates: false leaves the date range out (the weekly trend and the heatmap set their own range).
export function postWhere(filters, { dates = true } = {}) {
  const where = {}

  if (filters.category) where.category = filters.category
  if (filters.sentiment) where.sentiment_label = filters.sentiment
  if (filters.departmentId) where.department_id = filters.departmentId

  if (dates && (filters.from || filters.to)) where.created_at = dateRange(filters)

  return where
}

// The conditions for ISSUES (the clusters model). An issue is in the date range when its FIRST REPORT is in it.
// Its sentiment is the label of its average. Only issues that still have a published post count.
export function issueWhere(filters, { dates = true } = {}) {
  const where = { report_count: { [Op.gt]: 0 } }

  if (filters.category) where.category = filters.category
  if (filters.departmentId) where.department_id = filters.departmentId

  if (filters.sentiment === 'positive') where.avg_sentiment = { [Op.gte]: POSITIVE_AT }
  if (filters.sentiment === 'negative') where.avg_sentiment = { [Op.lte]: NEGATIVE_AT }
  if (filters.sentiment === 'neutral') where.avg_sentiment = { [Op.gt]: NEGATIVE_AT, [Op.lt]: POSITIVE_AT }

  if (dates && (filters.from || filters.to)) where.first_reported_at = dateRange(filters)

  return where
}

// One plain row per issue that still has a published post, with the numbers every analytics query needs.
// The numbers are the ones kept on the issue (recalculated from its published posts every time they change),
// so the analytics always agree with the Issues pages.
//   report_count, first_reported_at, avg_sentiment   from the published posts
//   acknowledged_at   the FIRST time the issue became Acknowledged
//   resolved_at       the LATEST time it became Resolved (only meaningful while the status is resolved)
export async function loadIssueScope(filters, options) {
  return Cluster.findAll({
    attributes: [
      'id', 'title', 'status', 'category', 'department_id', 'building_id', 'report_count',
      'first_reported_at', 'avg_sentiment', 'supporter_count', 'acknowledged_at', 'resolved_at'
    ],
    where: issueWhere(filters, options),
    raw: true
  })
}