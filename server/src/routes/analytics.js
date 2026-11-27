import { Router } from 'express'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { issueFilter, issueScopeSql, parseAnalyticsFilters, postFilter, sentimentLabel } from '../utils/analytics.js'
import { readDate, readText } from '../utils/mapFilters.js'
const router = Router()

// Analytics are for admins only (plan Section 2.5). The role is read from the database again on every request.
// A moderator or a student gets 403, and nobody signed in gets 401.
router.use(requireAuth, requireAdmin)

const MAX_TREND_DAYS = 730
const DEFAULT_TOP = 5
const MAX_TOP = 20

const round = (value, digits) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

// An average built from fewer than MIN_GROUP_SIZE posts is hidden (plan Section 8.2).
// The counts stay visible. Only the average is left out, and small says why.
function hideSmall(average, posts) {
  const small = posts > 0 && posts < config.minGroupSize

  return {
    avgSentiment: small || average === null || average === undefined ? null : round(average, 3),
    small
  }
}

function echoFilters(filters) {
  return {
    category: filters.category,
    sentiment: filters.sentiment,
    departmentId: filters.departmentId,
    from: filters.from,
    to: filters.to
  }
}

// ---------------------------------------------------------------
// GET /api/staff/analytics/summary?category=&sentiment=&departmentId=&from=&to=
// The KPI cards: total feedback, open issues, resolution rate, average response time (FR18).
// ---------------------------------------------------------------
router.get('/summary', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)

  const post = postFilter(filters, 1)
  const issue = issueFilter(filters, 1)

  const [posts, issues] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'positive')::int AS positive,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'neutral')::int AS neutral,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'negative')::int AS negative,
              AVG(p.sentiment_score)::double precision AS avg_sentiment
       FROM posts p
       WHERE p.status = 'published'${post.clause}`,
      post.params
    ),
    pool.query(
      `WITH issue_scope AS (${issueScopeSql(issue.clause)})
       SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'open')::int AS open,
              COUNT(*) FILTER (WHERE status = 'acknowledged')::int AS acknowledged,
              COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
              COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
              COUNT(*) FILTER (WHERE acknowledged_at IS NOT NULL)::int AS acknowledged_issues,
              (AVG(GREATEST(0, EXTRACT(EPOCH FROM (acknowledged_at - first_reported_at)) * 1000))
                 FILTER (WHERE acknowledged_at IS NOT NULL))::double precision AS avg_response_ms,
              (AVG(GREATEST(0, EXTRACT(EPOCH FROM (resolved_at - first_reported_at)) * 1000))
                 FILTER (WHERE status = 'resolved' AND resolved_at IS NOT NULL))::double precision AS avg_resolution_ms
       FROM issue_scope`,
      issue.params
    )
  ])

  const p = posts.rows[0]
  const i = issues.rows[0]
  const sentiment = hideSmall(p.avg_sentiment, p.total)

  return res.json({
    filters: echoFilters(filters),
    minGroupSize: config.minGroupSize,
    feedback: {
      total: p.total,
      positive: p.positive,
      neutral: p.neutral,
      negative: p.negative,
      avgSentiment: sentiment.avgSentiment,
      small: sentiment.small
    },
    issues: {
      total: i.total,
      // The "open issues" card: every issue that is not resolved yet
      active: i.total - i.resolved,
      byStatus: { open: i.open, acknowledged: i.acknowledged, in_progress: i.in_progress, resolved: i.resolved },
      resolved: i.resolved,
      // resolved / all issues in scope, in percent with one decimal (null when there are no issues)
      resolutionRate: i.total > 0 ? round((i.resolved / i.total) * 100, 1) : null
    },
    response: {
      acknowledgedIssues: i.acknowledged_issues,
      averageResponseMs: i.avg_response_ms === null ? null : Math.round(i.avg_response_ms),
      resolvedIssues: i.resolved,
      averageResolutionMs: i.avg_resolution_ms === null ? null : Math.round(i.avg_resolution_ms)
    },
    generatedAt: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// GET /api/staff/analytics/trend?category=&sentiment=&departmentId=&from=&to=
// One row per week (weeks start on Monday): posts, sentiment split, average sentiment, new issues, resolved issues.
// With no dates: the last 12 weeks including this one. Weeks with nothing in them are returned with zeros.
// The range can be two years at most.
// ---------------------------------------------------------------
router.get('/trend', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)

  // The range is worked out by the database, so "today" follows the database clock like every other date here
  const range = await pool.query(
    `SELECT to_char(r.to_day, 'YYYY-MM-DD') AS to_day,
            to_char(COALESCE($1::date, r.to_day - 77), 'YYYY-MM-DD') AS from_day
     FROM (SELECT COALESCE($2::date, CURRENT_DATE) AS to_day) r`,
    [filters.from, filters.to]
  )

  const { from_day: fromDay, to_day: toDay } = range.rows[0]
  const days = (Date.parse(toDay) - Date.parse(fromDay)) / 86400000

  if (days < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The start date must not be later than the end date.', { field: 'from' })
  }

  if (days > MAX_TREND_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a range of two years or less.', { field: 'from' })
  }

  // The weeks themselves are the date range, so the date filters are left out of both clauses
  const post = postFilter(filters, 3, { dates: false })
  const issue = issueFilter(filters, 3 + post.params.length, { dates: false })

  const result = await pool.query(
    `WITH weeks AS (
       SELECT generate_series(date_trunc('week', $1::date), date_trunc('week', $2::date), INTERVAL '1 week') AS week_start
     ),
     post_weeks AS (
       SELECT date_trunc('week', p.created_at) AS week_start,
              COUNT(*)::int AS posts,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'positive')::int AS positive,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'neutral')::int AS neutral,
              COUNT(*) FILTER (WHERE p.sentiment_label = 'negative')::int AS negative,
              AVG(p.sentiment_score)::double precision AS avg_sentiment
       FROM posts p
       WHERE p.status = 'published'
         AND p.created_at >= date_trunc('week', $1::date)
         AND p.created_at < date_trunc('week', $2::date) + INTERVAL '1 week'${post.clause}
       GROUP BY 1
     ),
     issue_scope AS (${issueScopeSql(issue.clause)}),
     new_issues AS (
       SELECT date_trunc('week', first_reported_at) AS week_start, COUNT(*)::int AS total
       FROM issue_scope
       GROUP BY 1
     ),
     resolved_issues AS (
       SELECT date_trunc('week', resolved_at) AS week_start, COUNT(*)::int AS total
       FROM issue_scope
       WHERE status = 'resolved' AND resolved_at IS NOT NULL
       GROUP BY 1
     )
     SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start,
            COALESCE(pw.posts, 0) AS posts,
            COALESCE(pw.positive, 0) AS positive,
            COALESCE(pw.neutral, 0) AS neutral,
            COALESCE(pw.negative, 0) AS negative,
            pw.avg_sentiment,
            COALESCE(ni.total, 0) AS new_issues,
            COALESCE(ri.total, 0) AS resolved_issues
     FROM weeks w
     LEFT JOIN post_weeks pw ON pw.week_start = w.week_start
     LEFT JOIN new_issues ni ON ni.week_start = w.week_start
     LEFT JOIN resolved_issues ri ON ri.week_start = w.week_start
     ORDER BY w.week_start ASC`,
    [fromDay, toDay, ...post.params, ...issue.params]
  )

  return res.json({
    filters: echoFilters(filters),
    range: { from: fromDay, to: toDay },
    minGroupSize: config.minGroupSize,
    weeks: result.rows.map((row) => {
      const sentiment = hideSmall(row.avg_sentiment, row.posts)

      return {
        weekStart: row.week_start,
        posts: row.posts,
        positive: row.positive,
        neutral: row.neutral,
        negative: row.negative,
        avgSentiment: sentiment.avgSentiment,
        small: sentiment.small,
        newIssues: row.new_issues,
        resolvedIssues: row.resolved_issues
      }
    })
  })
})

// ---------------------------------------------------------------
// GET /api/staff/analytics/by-department?category=&sentiment=&departmentId=&from=&to=
// One row per department (also the ones with nothing yet), plus a "Not assigned" row when some feedback or issue has
// no department. Sorted by open issues, the busiest first.
// ---------------------------------------------------------------
router.get('/by-department', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)

  const post = postFilter(filters, 1)
  const issue = issueFilter(filters, 1 + post.params.length)
  const onlyOne = filters.departmentId ? `AND dep.id = $${1 + post.params.length + issue.params.length}::uuid` : ''
  const extra = filters.departmentId ? [filters.departmentId] : []

  const result = await pool.query(
    `WITH issue_scope AS (${issueScopeSql(issue.clause)}),
     issue_totals AS (
       SELECT department_id,
              COUNT(*)::int AS issues,
              COUNT(*) FILTER (WHERE status <> 'resolved')::int AS active,
              COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved
       FROM issue_scope
       GROUP BY department_id
     ),
     post_totals AS (
       SELECT p.department_id,
              COUNT(*)::int AS posts,
              AVG(p.sentiment_score)::double precision AS avg_sentiment
       FROM posts p
       WHERE p.status = 'published'${post.clause}
       GROUP BY p.department_id
     )
     SELECT dep.id, dep.code, dep.name,
            COALESCE(it.issues, 0) AS issues,
            COALESCE(it.active, 0) AS active,
            COALESCE(it.resolved, 0) AS resolved,
            COALESCE(pt.posts, 0) AS posts,
            pt.avg_sentiment
     FROM (
       SELECT id, code, name FROM departments
       UNION ALL
       SELECT NULL::uuid, NULL::varchar, NULL::varchar
     ) dep
     LEFT JOIN issue_totals it ON it.department_id IS NOT DISTINCT FROM dep.id
     LEFT JOIN post_totals pt ON pt.department_id IS NOT DISTINCT FROM dep.id
     WHERE (dep.id IS NOT NULL OR COALESCE(it.issues, 0) > 0 OR COALESCE(pt.posts, 0) > 0) ${onlyOne}
     ORDER BY COALESCE(it.active, 0) DESC, COALESCE(it.issues, 0) DESC, dep.name ASC NULLS LAST`,
    [...post.params, ...issue.params, ...extra]
  )

  return res.json({
    filters: echoFilters(filters),
    minGroupSize: config.minGroupSize,
    departments: result.rows.map((row) => {
      const sentiment = hideSmall(row.avg_sentiment, row.posts)

      return {
        id: row.id,
        code: row.code,
        name: row.name || 'Not assigned',
        issues: row.issues,
        active: row.active,
        resolved: row.resolved,
        resolutionRate: row.issues > 0 ? round((row.resolved / row.issues) * 100, 1) : null,
        posts: row.posts,
        avgSentiment: sentiment.avgSentiment,
        small: sentiment.small
      }
    })
  })
})

// ---------------------------------------------------------------
// GET /api/staff/analytics/top-issues?limit=5&category=&sentiment=&departmentId=&from=&to=
// The unresolved issues that need attention most: most reports first, then most me-toos, then the oldest.
// (An impact score with weights is on the stretch list.)
// ---------------------------------------------------------------
function readLimit(query) {
  const text = typeof query.limit === 'string' ? query.limit.trim() : ''

  if (text === '') return DEFAULT_TOP

  const number = Number(text)

  if (!Number.isInteger(number) || number < 1 || number > MAX_TOP) {
    throw new AppError(400, 'VALIDATION_ERROR', `limit must be a whole number from 1 to ${MAX_TOP}.`, { field: 'limit' })
  }

  return number
}

router.get('/top-issues', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const limit = readLimit(req.query)

  const issue = issueFilter(filters, 1)

  const result = await pool.query(
    `WITH issue_scope AS (${issueScopeSql(issue.clause)})
     SELECT i.id, i.title, i.status, i.category, i.reports, i.first_reported_at, i.avg_sentiment,
            i.department_id, d.name AS department_name,
            i.building_id, b.name AS building_name,
            (SELECT COUNT(*)::int FROM cluster_votes v WHERE v.cluster_id = i.id) AS supporters,
            FLOOR(EXTRACT(EPOCH FROM (NOW() - i.first_reported_at)) / 86400)::int AS days_open
     FROM issue_scope i
     LEFT JOIN departments d ON d.id = i.department_id
     LEFT JOIN buildings b ON b.id = i.building_id
     WHERE i.status <> 'resolved'
     ORDER BY i.reports DESC, supporters DESC, i.first_reported_at ASC, i.id ASC
     LIMIT $${1 + issue.params.length}`,
    [...issue.params, limit]
  )

  return res.json({
    filters: echoFilters(filters),
    limit,
    issues: result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      category: row.category,
      department: row.department_id ? { id: row.department_id, name: row.department_name } : null,
      building: row.building_id ? { id: row.building_id, name: row.building_name } : null,
      reports: row.reports,
      supporters: row.supporters,
      avgSentiment: round(row.avg_sentiment, 3),
      sentiment: sentimentLabel(row.avg_sentiment),
      firstReportedAt: row.first_reported_at,
      daysOpen: row.days_open
    }))
  })
})


// ---------------------------------------------------------------
// H32: heatmap (FR16)
// Rows are departments, columns are weeks (Monday to Sunday), the color is the average sentiment.
// A cell with fewer than MIN_GROUP_SIZE published posts is hidden: no average and no post count are sent.
// The drill-down route refuses such a cell too, so it cannot be opened by calling the API by hand.
// ---------------------------------------------------------------
const MAX_HEATMAP_DAYS = 365
const DRILL_DEFAULT_LIMIT = 20
const DRILL_MAX_LIMIT = 50
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function readWholeNumber(query, field, fallback, min, max) {
  const text = readText(query, field)

  if (text === '') return fallback

  const number = Number(text)

  if (!Number.isInteger(number) || number < min || number > max) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a whole number from ${min} to ${max}.`, { field })
  }

  return number
}

// The weeks the grid covers. With no dates: the last 12 weeks including this one (the same rule as the trend).
// The range is worked out by the database, so "today" follows the database clock like every other date here.
async function resolveWeekRange(filters) {
  const range = await pool.query(
    `SELECT to_char(r.to_day, 'YYYY-MM-DD') AS to_day,
            to_char(COALESCE($1::date, r.to_day - 77), 'YYYY-MM-DD') AS from_day
     FROM (SELECT COALESCE($2::date, CURRENT_DATE) AS to_day) r`,
    [filters.from, filters.to]
  )

  const { from_day: fromDay, to_day: toDay } = range.rows[0]
  const days = (Date.parse(toDay) - Date.parse(fromDay)) / 86400000

  if (days < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The start date must not be later than the end date.', { field: 'from' })
  }

  if (days > MAX_HEATMAP_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a range of one year or less.', { field: 'from' })
  }

  return { fromDay, toDay }
}

// ---------------------------------------------------------------
// GET /api/staff/analytics/heatmap?category=&sentiment=&departmentId=&from=&to=
// ---------------------------------------------------------------
router.get('/heatmap', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const { fromDay, toDay } = await resolveWeekRange(filters)

  // The weeks are the date range, so the date filters are left out of the clause
  const post = postFilter(filters, 3, { dates: false })

  const [weekRows, departmentRows, cellRows] = await Promise.all([
    pool.query(
      `SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start
       FROM (
         SELECT generate_series(date_trunc('week', $1::date), date_trunc('week', $2::date), INTERVAL '1 week') AS week_start
       ) w
       ORDER BY w.week_start ASC`,
      [fromDay, toDay]
    ),
    pool.query('SELECT id, code, name FROM departments ORDER BY name ASC'),
    pool.query(
      `SELECT to_char(date_trunc('week', p.created_at), 'YYYY-MM-DD') AS week_start,
              p.department_id,
              COUNT(*)::int AS posts,
              AVG(p.sentiment_score)::double precision AS avg_sentiment
       FROM posts p
       WHERE p.status = 'published'
         AND p.created_at >= date_trunc('week', $1::date)
         AND p.created_at < date_trunc('week', $2::date) + INTERVAL '1 week'${post.clause}
       GROUP BY 1, 2`,
      [fromDay, toDay, ...post.params]
    )
  ])

  const weeks = weekRows.rows.map((row) => row.week_start)

  const byCell = new Map()
  for (const row of cellRows.rows) {
    byCell.set(`${row.department_id || 'none'}|${row.week_start}`, row)
  }

  let hiddenCells = 0

  const buildRow = (id, code, name) => {
    let total = 0

    const cells = weeks.map((weekStart) => {
      const found = byCell.get(`${id || 'none'}|${weekStart}`)
      const posts = found ? found.posts : 0
      total += posts

      const hidden = hideSmall(found ? found.avg_sentiment : null, posts)
      if (hidden.small) hiddenCells += 1

      return {
        weekStart,
        // A hidden cell sends no count and no average
        posts: hidden.small ? null : posts,
        avgSentiment: hidden.avgSentiment,
        sentiment: sentimentLabel(hidden.avgSentiment),
        small: hidden.small
      }
    })

    return { id, code, name, total, cells }
  }

  const wanted = filters.departmentId
    ? departmentRows.rows.filter((department) => department.id === filters.departmentId.toLowerCase())
    : departmentRows.rows

  const rows = wanted.map((department) => buildRow(department.id, department.code, department.name))

  // Feedback that has no department gets its own row, only when there is some
  const hasUnassigned = [...byCell.keys()].some((key) => key.startsWith('none|'))
  if (!filters.departmentId && hasUnassigned) {
    rows.push(buildRow(null, null, 'Not assigned'))
  }

  return res.json({
    filters: echoFilters(filters),
    range: { from: fromDay, to: toDay },
    minGroupSize: config.minGroupSize,
    weeks,
    // Every department, so the filter bar can list them even when one is selected
    departments: departmentRows.rows.map((department) => ({
      id: department.id,
      code: department.code,
      name: department.name
    })),
    rows: rows.map(({ id, code, name, cells }) => ({ id, code, name, cells })),
    hiddenCells,
    generatedAt: new Date().toISOString()
  })
})

// ---------------------------------------------------------------
// GET /api/staff/analytics/heatmap/posts?cellDepartment=<id or none>&weekStart=YYYY-MM-DD
//     &category=&sentiment=&limit=20&offset=0
// The posts behind ONE cell (the drill-down drawer). The same rules as the heatmap: published posts of that
// department in that Monday to Sunday week, narrowed by category and sentiment.
// A cell with fewer than MIN_GROUP_SIZE posts answers 403 SMALL_GROUP. No author is read anywhere.
// ---------------------------------------------------------------
router.get('/heatmap/posts', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)

  const weekStart = readDate(req.query, 'weekStart')
  if (!weekStart) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a week.', { field: 'weekStart' })
  }

  const cellDepartment = readText(req.query, 'cellDepartment').toLowerCase()
  if (cellDepartment !== 'none' && !UUID_PATTERN.test(cellDepartment)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid department.', { field: 'cellDepartment' })
  }

  const limit = readWholeNumber(req.query, 'limit', DRILL_DEFAULT_LIMIT, 1, DRILL_MAX_LIMIT)
  const offset = readWholeNumber(req.query, 'offset', 0, 0, 100000)

  // The cell itself fixes the department and the week, so those filters are not used here
  const extra = postFilter({ ...filters, departmentId: null, from: null, to: null }, 3, { dates: false })

  let departmentName = 'Not assigned'
  const params = [weekStart]
  let where = `p.status = 'published'
    AND p.created_at >= date_trunc('week', $1::date)
    AND p.created_at < date_trunc('week', $1::date) + INTERVAL '1 week'`

  if (cellDepartment === 'none') {
    where += ' AND p.department_id IS NULL'
  } else {
    const found = await pool.query('SELECT name FROM departments WHERE id = $1', [cellDepartment])

    if (found.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Department not found.')
    }

    departmentName = found.rows[0].name
    params.push(cellDepartment)
    where += ` AND p.department_id = $2::uuid`
  }

  // The category and sentiment placeholders must follow the ones above ($1 and maybe $2)
  const extraShift = postFilter({ ...filters, departmentId: null, from: null, to: null }, params.length + 1, {
    dates: false
  })
  where += extraShift.clause
  params.push(...extraShift.params)

  // `extra` was only built to show the shape; extraShift is the one used
  void extra

  const count = await pool.query(
    `SELECT to_char(date_trunc('week', $1::date), 'YYYY-MM-DD') AS week_start,
            COUNT(*)::int AS total,
            AVG(p.sentiment_score)::double precision AS avg_sentiment
     FROM posts p
     WHERE ${where}`,
    params
  )

  const total = count.rows[0].total

  if (total < config.minGroupSize) {
    throw new AppError(
      403,
      'SMALL_GROUP',
      `This cell has fewer than ${config.minGroupSize} posts, so its posts are hidden to protect privacy.`
    )
  }

  const limitRef = `$${params.length + 1}`
  const offsetRef = `$${params.length + 2}`

  const result = await pool.query(
    `SELECT p.id, p.category, p.target, p.rating, p.content, p.sentiment_label, p.floor, p.room,
            b.name AS building_name, p.created_at
     FROM posts p
     LEFT JOIN buildings b ON b.id = p.building_id
     WHERE ${where}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ${limitRef} OFFSET ${offsetRef}`,
    [...params, limit, offset]
  )

  const average = round(count.rows[0].avg_sentiment, 3)

  return res.json({
    department: { id: cellDepartment === 'none' ? null : cellDepartment, name: departmentName },
    weekStart: count.rows[0].week_start,
    minGroupSize: config.minGroupSize,
    total,
    avgSentiment: average,
    sentiment: sentimentLabel(average),
    posts: result.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      rating: row.rating,
      content: row.content,
      sentiment: row.sentiment_label,
      buildingName: row.building_name,
      floor: row.floor,
      room: row.room,
      createdAt: row.created_at
    })),
    hasMore: offset + result.rows.length < total
  })
})
export default router