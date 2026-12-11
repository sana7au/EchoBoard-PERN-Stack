import { Router } from 'express'
import { Op, fn, col } from 'sequelize'
import { Building, Department, Cluster, Post } from '../db/models.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { loadIssueScope, issueWhere, parseAnalyticsFilters, postWhere, sentimentLabel } from '../utils/analytics.js'
import { readDate, readText } from '../utils/mapFilters.js'
import { dayKey, daysBetween, defaultRange, mondayOf, startOfDay, weekKeyOf, weekKeysBetween } from '../utils/weeks.js'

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

// The database cuts posts into Monday-to-Sunday weeks (in the time zone of the session, see db/sequelize.js)
const weekColumn = () => fn('date_trunc', 'week', col('posts.created_at'))

// Adds one grouped row to a bucket: { posts, positive, neutral, negative, sum }
function emptyBucket() {
  return { posts: 0, positive: 0, neutral: 0, negative: 0, sum: 0 }
}

function addToBucket(bucket, row) {
  const total = Number(row.total)

  bucket.posts += total
  bucket[row.sentiment_label] += total
  bucket.sum += Number(row.score_sum)
}

const average = (bucket) => (bucket.posts > 0 ? bucket.sum / bucket.posts : null)

// ---------------------------------------------------------------
// GET /api/staff/analytics/summary?category=&sentiment=&departmentId=&from=&to=
// The KPI cards: total feedback, open issues, resolution rate, average response time (FR18).
// ---------------------------------------------------------------
router.get('/summary', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)

  const [grouped, issues] = await Promise.all([
    Post.findAll({
      attributes: ['sentiment_label', [fn('COUNT', col('id')), 'total'], [fn('SUM', col('sentiment_score')), 'score_sum']],
      where: { status: 'published', ...postWhere(filters) },
      group: ['sentiment_label'],
      raw: true
    }),
    loadIssueScope(filters)
  ])

  const posts = emptyBucket()
  grouped.forEach((row) => addToBucket(posts, row))

  const byStatus = { open: 0, acknowledged: 0, in_progress: 0, resolved: 0 }
  let acknowledgedIssues = 0
  let responseTotal = 0
  let resolutionTotal = 0

  for (const issue of issues) {
    byStatus[issue.status] += 1

    const first = new Date(issue.first_reported_at).getTime()

    if (issue.acknowledged_at) {
      acknowledgedIssues += 1
      responseTotal += Math.max(0, new Date(issue.acknowledged_at).getTime() - first)
    }

    if (issue.status === 'resolved' && issue.resolved_at) {
      resolutionTotal += Math.max(0, new Date(issue.resolved_at).getTime() - first)
    }
  }

  const resolvedWithDate = issues.filter((issue) => issue.status === 'resolved' && issue.resolved_at).length
  const sentiment = hideSmall(average(posts), posts.posts)

  return res.json({
    filters: echoFilters(filters),
    minGroupSize: config.minGroupSize,
    feedback: {
      total: posts.posts,
      positive: posts.positive,
      neutral: posts.neutral,
      negative: posts.negative,
      avgSentiment: sentiment.avgSentiment,
      small: sentiment.small
    },
    issues: {
      total: issues.length,
      // The "open issues" card: every issue that is not resolved yet
      active: issues.length - byStatus.resolved,
      byStatus,
      resolved: byStatus.resolved,
      // resolved / all issues in scope, in percent with one decimal (null when there are no issues)
      resolutionRate: issues.length > 0 ? round((byStatus.resolved / issues.length) * 100, 1) : null
    },
    response: {
      acknowledgedIssues,
      averageResponseMs: acknowledgedIssues > 0 ? Math.round(responseTotal / acknowledgedIssues) : null,
      resolvedIssues: byStatus.resolved,
      averageResolutionMs: resolvedWithDate > 0 ? Math.round(resolutionTotal / resolvedWithDate) : null
    },
    generatedAt: new Date().toISOString()
  })
})

// The weeks of the trend and the heatmap: the date range, or the last 12 weeks including this one.
// The range can be limited to maxDays.
function resolveWeekRange(filters, maxDays, tooLong) {
  const { fromDay, toDay } = defaultRange(filters.from, filters.to)
  const days = daysBetween(fromDay, toDay)

  if (days < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The start date must not be later than the end date.', { field: 'from' })
  }

  if (days > maxDays) {
    throw new AppError(400, 'VALIDATION_ERROR', tooLong, { field: 'from' })
  }

  return { fromDay, toDay }
}

// The posts of the weeks in the range (whole Monday-to-Sunday weeks), with the filters but without their own dates
function weekRangeWhere(filters, fromDay, toDay) {
  const end = mondayOf(startOfDay(toDay))
  end.setDate(end.getDate() + 7)

  return {
    status: 'published',
    ...postWhere(filters, { dates: false }),
    created_at: { [Op.gte]: mondayOf(startOfDay(fromDay)), [Op.lt]: end }
  }
}

// ---------------------------------------------------------------
// GET /api/staff/analytics/trend?category=&sentiment=&departmentId=&from=&to=
// One row per week (weeks start on Monday): posts, sentiment split, average sentiment, new issues, resolved issues.
// With no dates: the last 12 weeks including this one. Weeks with nothing in them are returned with zeros.
// The range can be two years at most.
// ---------------------------------------------------------------
router.get('/trend', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const { fromDay, toDay } = resolveWeekRange(filters, MAX_TREND_DAYS, 'Choose a range of two years or less.')

  // The weeks themselves are the date range, so the date filters are left out of both queries
  const [grouped, issues] = await Promise.all([
    Post.findAll({
      attributes: [
        [weekColumn(), 'week_start'],
        'sentiment_label',
        [fn('COUNT', col('posts.id')), 'total'],
        [fn('SUM', col('posts.sentiment_score')), 'score_sum']
      ],
      where: weekRangeWhere(filters, fromDay, toDay),
      group: [weekColumn(), 'sentiment_label'],
      raw: true
    }),
    loadIssueScope(filters, { dates: false })
  ])

  const postWeeks = new Map()

  for (const row of grouped) {
    const key = dayKey(new Date(row.week_start))
    if (!postWeeks.has(key)) postWeeks.set(key, emptyBucket())
    addToBucket(postWeeks.get(key), row)
  }

  const newIssues = new Map()
  const resolvedIssues = new Map()

  for (const issue of issues) {
    const key = weekKeyOf(issue.first_reported_at)
    newIssues.set(key, (newIssues.get(key) || 0) + 1)

    if (issue.status === 'resolved' && issue.resolved_at) {
      const resolvedKey = weekKeyOf(issue.resolved_at)
      resolvedIssues.set(resolvedKey, (resolvedIssues.get(resolvedKey) || 0) + 1)
    }
  }

  return res.json({
    filters: echoFilters(filters),
    range: { from: fromDay, to: toDay },
    minGroupSize: config.minGroupSize,
    weeks: weekKeysBetween(fromDay, toDay).map((weekStart) => {
      const bucket = postWeeks.get(weekStart) || emptyBucket()
      const sentiment = hideSmall(average(bucket), bucket.posts)

      return {
        weekStart,
        posts: bucket.posts,
        positive: bucket.positive,
        neutral: bucket.neutral,
        negative: bucket.negative,
        avgSentiment: sentiment.avgSentiment,
        small: sentiment.small,
        newIssues: newIssues.get(weekStart) || 0,
        resolvedIssues: resolvedIssues.get(weekStart) || 0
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

  const [departments, grouped, issues] = await Promise.all([
    Department.findAll({ attributes: ['id', 'code', 'name'], raw: true }),
    Post.findAll({
      attributes: ['department_id', 'sentiment_label', [fn('COUNT', col('id')), 'total'], [fn('SUM', col('sentiment_score')), 'score_sum']],
      where: { status: 'published', ...postWhere(filters) },
      group: ['department_id', 'sentiment_label'],
      raw: true
    }),
    loadIssueScope(filters)
  ])

  const postsBy = new Map()
  for (const row of grouped) {
    const key = row.department_id || 'none'
    if (!postsBy.has(key)) postsBy.set(key, emptyBucket())
    addToBucket(postsBy.get(key), row)
  }

  const issuesBy = new Map()
  for (const issue of issues) {
    const key = issue.department_id || 'none'
    if (!issuesBy.has(key)) issuesBy.set(key, { issues: 0, active: 0, resolved: 0 })

    const entry = issuesBy.get(key)
    entry.issues += 1
    if (issue.status === 'resolved') entry.resolved += 1
    else entry.active += 1
  }

  const rows = departments.map((department) => ({ ...department }))

  // Feedback or issues without a department get their own row, only when there is some
  if (postsBy.has('none') || issuesBy.has('none')) rows.push({ id: null, code: null, name: null })

  const result = rows
    .filter((row) => !filters.departmentId || row.id === filters.departmentId.toLowerCase())
    .map((row) => {
      const key = row.id || 'none'
      const issueTotals = issuesBy.get(key) || { issues: 0, active: 0, resolved: 0 }
      const bucket = postsBy.get(key) || emptyBucket()

      return { ...row, ...issueTotals, bucket }
    })
    .sort((a, b) => {
      if (b.active !== a.active) return b.active - a.active
      if (b.issues !== a.issues) return b.issues - a.issues
      if (a.name === null) return 1
      if (b.name === null) return -1
      return a.name.localeCompare(b.name)
    })

  return res.json({
    filters: echoFilters(filters),
    minGroupSize: config.minGroupSize,
    departments: result.map((row) => {
      const sentiment = hideSmall(average(row.bucket), row.bucket.posts)

      return {
        id: row.id,
        code: row.code,
        name: row.name || 'Not assigned',
        issues: row.issues,
        active: row.active,
        resolved: row.resolved,
        resolutionRate: row.issues > 0 ? round((row.resolved / row.issues) * 100, 1) : null,
        posts: row.bucket.posts,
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

  const found = await Cluster.findAll({
    attributes: [
      'id', 'title', 'status', 'category', 'department_id', 'building_id', 'report_count',
      'first_reported_at', 'avg_sentiment', 'supporter_count'
    ],
    where: { ...issueWhere(filters), status: { [Op.ne]: 'resolved' } },
    include: [
      { model: Department, as: 'department', attributes: ['name'], required: false },
      { model: Building, as: 'building', attributes: ['name'], required: false }
    ],
    order: [['report_count', 'DESC'], ['supporter_count', 'DESC'], ['first_reported_at', 'ASC'], ['id', 'ASC']],
    limit
  })

  const now = Date.now()

  return res.json({
    filters: echoFilters(filters),
    limit,
    issues: found
      .map((instance) => instance.get({ plain: true }))
      .map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        category: row.category,
        department: row.department_id ? { id: row.department_id, name: row.department ? row.department.name : null } : null,
        building: row.building_id ? { id: row.building_id, name: row.building ? row.building.name : null } : null,
        reports: row.report_count,
        supporters: row.supporter_count,
        avgSentiment: round(row.avg_sentiment, 3),
        sentiment: sentimentLabel(row.avg_sentiment),
        firstReportedAt: row.first_reported_at,
        daysOpen: Math.floor((now - new Date(row.first_reported_at).getTime()) / 86400000)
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

// ---------------------------------------------------------------
// GET /api/staff/analytics/heatmap?category=&sentiment=&departmentId=&from=&to=
// ---------------------------------------------------------------
router.get('/heatmap', async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const { fromDay, toDay } = resolveWeekRange(filters, MAX_HEATMAP_DAYS, 'Choose a range of one year or less.')

  const [departments, grouped] = await Promise.all([
    Department.findAll({ attributes: ['id', 'code', 'name'], order: [['name', 'ASC']], raw: true }),
    Post.findAll({
      attributes: [
        [weekColumn(), 'week_start'],
        'department_id',
        [fn('COUNT', col('posts.id')), 'total'],
        [fn('AVG', col('posts.sentiment_score')), 'avg_sentiment']
      ],
      where: weekRangeWhere(filters, fromDay, toDay),
      group: [weekColumn(), 'department_id'],
      raw: true
    })
  ])

  const weeks = weekKeysBetween(fromDay, toDay)

  const byCell = new Map()
  for (const row of grouped) {
    byCell.set(`${row.department_id || 'none'}|${dayKey(new Date(row.week_start))}`, {
      posts: Number(row.total),
      avg_sentiment: row.avg_sentiment === null ? null : Number(row.avg_sentiment)
    })
  }

  let hiddenCells = 0

  const buildRow = (id, code, name) => {
    const cells = weeks.map((weekStart) => {
      const found = byCell.get(`${id || 'none'}|${weekStart}`)
      const posts = found ? found.posts : 0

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

    return { id, code, name, cells }
  }

  const wanted = filters.departmentId
    ? departments.filter((department) => department.id === filters.departmentId.toLowerCase())
    : departments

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
    departments: departments.map((department) => ({
      id: department.id,
      code: department.code,
      name: department.name
    })),
    rows,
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
  const monday = mondayOf(startOfDay(weekStart))
  const nextMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7)

  const where = {
    status: 'published',
    ...postWhere({ ...filters, departmentId: null, from: null, to: null }),
    created_at: { [Op.gte]: monday, [Op.lt]: nextMonday },
    department_id: cellDepartment === 'none' ? null : cellDepartment
  }

  let departmentName = 'Not assigned'

  if (cellDepartment !== 'none') {
    const found = await Department.findByPk(cellDepartment, { attributes: ['name'], raw: true })

    if (!found) {
      throw new AppError(404, 'NOT_FOUND', 'Department not found.')
    }

    departmentName = found.name
  }

  const count = await Post.findOne({
    attributes: [[fn('COUNT', col('id')), 'total'], [fn('AVG', col('sentiment_score')), 'avg_sentiment']],
    where,
    raw: true
  })

  const total = Number(count.total)

  if (total < config.minGroupSize) {
    throw new AppError(
      403,
      'SMALL_GROUP',
      `This cell has fewer than ${config.minGroupSize} posts, so its posts are hidden to protect privacy.`
    )
  }

  const found = await Post.findAll({
    attributes: ['id', 'category', 'target', 'rating', 'content', 'sentiment_label', 'floor', 'room', 'created_at'],
    where,
    include: [{ model: Building, as: 'building', attributes: ['name'], required: false }],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit,
    offset
  })

  const rows = found.map((instance) => instance.get({ plain: true }))
  const averageScore = round(Number(count.avg_sentiment), 3)

  return res.json({
    department: { id: cellDepartment === 'none' ? null : cellDepartment, name: departmentName },
    weekStart: dayKey(monday),
    minGroupSize: config.minGroupSize,
    total,
    avgSentiment: averageScore,
    sentiment: sentimentLabel(averageScore),
    posts: rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      rating: row.rating,
      content: row.content,
      sentiment: row.sentiment_label,
      buildingName: row.building ? row.building.name : null,
      floor: row.floor,
      room: row.room,
      createdAt: row.created_at
    })),
    hasMore: offset + rows.length < total
  })
})

export default router