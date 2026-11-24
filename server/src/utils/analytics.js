import { AppError } from '../middleware/errors.js'
import { MAP_CATEGORIES, MAP_SENTIMENTS, readDate, readText } from './mapFilters.js'

// Shared by the analytics endpoints (H31) and, later, the heatmap (H32) and the CSV export (H35).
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

// The SQL conditions for POSTS that use the alias p, each one starting with AND.
// firstParam is the number of the first $ placeholder this clause may use.
// Returns { clause, params }: add params to the query values, right after the ones before firstParam.
// dates: false leaves the date range out (the weekly trend sets its own range).
// "from" starts at midnight of that day and "to" includes the whole of that day (database time zone).
export function postFilter(filters, firstParam, { dates = true } = {}) {
  const params = []

  const add = (value) => {
    params.push(value)
    return `$${firstParam + params.length - 1}`
  }

  let clause = ''

  if (filters.category) clause += ` AND p.category = ${add(filters.category)}`
  if (filters.sentiment) clause += ` AND p.sentiment_label = ${add(filters.sentiment)}`
  if (filters.departmentId) clause += ` AND p.department_id = ${add(filters.departmentId)}::uuid`
  if (dates && filters.from) clause += ` AND p.created_at >= ${add(filters.from)}::date`
  if (dates && filters.to) clause += ` AND p.created_at < (${add(filters.to)}::date + 1)`

  return { clause, params }
}

const ISSUE_LABEL_SQL = `CASE WHEN s.avg_sentiment >= ${POSITIVE_AT} THEN 'positive'
       WHEN s.avg_sentiment <= ${NEGATIVE_AT} THEN 'negative'
       ELSE 'neutral' END`

// The SQL conditions for ISSUES inside issueScopeSql (aliases c, s and h), each one starting with AND.
// An issue is in the date range when its FIRST REPORT is in it. Its sentiment is the label of its average.
export function issueFilter(filters, firstParam, { dates = true } = {}) {
  const params = []

  const add = (value) => {
    params.push(value)
    return `$${firstParam + params.length - 1}`
  }

  let clause = ''

  if (filters.category) clause += ` AND c.category = ${add(filters.category)}`
  if (filters.sentiment) clause += ` AND ${ISSUE_LABEL_SQL} = ${add(filters.sentiment)}`
  if (filters.departmentId) clause += ` AND c.department_id = ${add(filters.departmentId)}::uuid`
  if (dates && filters.from) clause += ` AND s.first_reported_at >= ${add(filters.from)}::date`
  if (dates && filters.to) clause += ` AND s.first_reported_at < (${add(filters.to)}::date + 1)`

  return { clause, params }
}

// One row per issue that still has a published post, with the numbers every analytics query needs.
// Everything is worked out from the posts and the status history (not from the stored columns), the same way as
// the issue API of H26 and H30, so the analytics always agree with the Issues pages.
//   reports, first_reported_at, avg_sentiment   from the published posts
//   acknowledged_at   the FIRST time the issue became Acknowledged
//   resolved_at       the LATEST time it became Resolved (only meaningful while the status is resolved)
// Use it as a CTE:  WITH issue_scope AS (${issueScopeSql(clause)})
export function issueScopeSql(clause = '') {
  return `
    SELECT c.id, c.title, c.status, c.category, c.department_id, c.building_id,
           s.reports, s.first_reported_at, s.avg_sentiment,
           h.acknowledged_at, h.resolved_at
    FROM clusters c
    JOIN LATERAL (
      SELECT COUNT(*)::int AS reports,
             MIN(p.created_at) AS first_reported_at,
             AVG(p.sentiment_score) AS avg_sentiment
      FROM posts p
      WHERE p.cluster_id = c.id AND p.status = 'published'
    ) s ON s.reports > 0
    LEFT JOIN LATERAL (
      SELECT MIN(sh.changed_at) FILTER (WHERE sh.new_status = 'acknowledged') AS acknowledged_at,
             MAX(sh.changed_at) FILTER (WHERE sh.new_status = 'resolved') AS resolved_at
      FROM cluster_status_history sh
      WHERE sh.cluster_id = c.id
    ) h ON TRUE
    WHERE TRUE${clause}`
}