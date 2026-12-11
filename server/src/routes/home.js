import { Router } from 'express'
import { Op, fn, col } from 'sequelize'
import { Building, Cluster, OfficialResponse, Poll, Post } from '../db/models.js'
import config from '../config/env.js'
import { sentimentLabel } from '../utils/analytics.js'
import { statusWhere } from '../utils/pollResults.js'

const router = Router()

// The campus overview for the Home page (H36). Public: visitors, guests and students all see the same numbers.
//
// Privacy: only published posts are counted. No author, hash, user id or staff name is read anywhere in this file.
// An issue is public only while it still holds a published post (the same rule as GET /api/issues).
// The mood average of the week is hidden when fewer than MIN_GROUP_SIZE posts were written.

const TRENDING_LIMIT = 4
const FEEDBACK_LIMIT = 5
const RESPONSE_LIMIT = 4
const FEEDBACK_EXCERPT = 220
const RESPONSE_EXCERPT = 260

const round = (value, digits) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

// Cuts long text for the cards. Array.from keeps emoji and Urdu letters whole.
function excerpt(text, max) {
  const letters = Array.from(String(text || ''))

  return letters.length > max ? `${letters.slice(0, max - 1).join('').trimEnd()}...` : letters.join('')
}

// This week (the last 7 days) against last week (the 7 days before)
function trendFor(thisWeek, lastWeek) {
  if (thisWeek > lastWeek) return 'up'
  if (thisWeek < lastWeek) return 'down'
  return 'flat'
}

const DAY = 24 * 60 * 60 * 1000

// Published posts of each issue inside a time window, as a Map(issueId -> count)
async function postsPerIssue(where) {
  const counted = await Post.findAll({
    attributes: ['cluster_id', [fn('COUNT', col('id')), 'total']],
    where: { status: 'published', cluster_id: { [Op.ne]: null }, ...where },
    group: ['cluster_id'],
    raw: true
  })

  return new Map(counted.map((row) => [row.cluster_id, Number(row.total)]))
}

// An issue is public only while it still holds a published post (its stored report_count)
const VISIBLE_ISSUE = { report_count: { [Op.gt]: 0 } }

// ---------------------------------------------------------------
// The numbers of the page, one function per block (all of them run at the same time)
// ---------------------------------------------------------------

// Feedback counters and the mood of the week
async function loadFeedback(now) {
  const weekAgo = new Date(now - 7 * DAY)
  const twoWeeksAgo = new Date(now - 14 * DAY)

  const [total, lastWeek, thisWeekGroups] = await Promise.all([
    Post.count({ where: { status: 'published' } }),
    Post.count({ where: { status: 'published', created_at: { [Op.lte]: weekAgo, [Op.gt]: twoWeeksAgo } } }),
    Post.findAll({
      attributes: ['sentiment_label', [fn('COUNT', col('id')), 'total'], [fn('SUM', col('sentiment_score')), 'score_sum']],
      where: { status: 'published', created_at: { [Op.gt]: weekAgo } },
      group: ['sentiment_label'],
      raw: true
    })
  ])

  const week = { positive: 0, neutral: 0, negative: 0, sum: 0, count: 0 }

  for (const row of thisWeekGroups) {
    week[row.sentiment_label] = Number(row.total)
    week.count += Number(row.total)
    week.sum += Number(row.score_sum)
  }

  return {
    total,
    this_week: week.count,
    last_week: lastWeek,
    positive: week.positive,
    neutral: week.neutral,
    negative: week.negative,
    week_avg: week.count > 0 ? week.sum / week.count : null
  }
}

// Issue counts and the accountability numbers. The response time runs from the first published report
// to the FIRST acknowledgement (plan Section 7.5), like the analytics and the timeline.
async function loadIssues(now) {
  const issues = await Cluster.findAll({
    attributes: ['status', 'first_reported_at', 'acknowledged_at', 'resolved_at'],
    where: VISIBLE_ISSUE,
    raw: true
  })

  let active = 0
  let resolved = 0
  let resolvedLast30 = 0
  let acknowledged = 0
  let responseMsTotal = 0

  for (const issue of issues) {
    if (issue.status === 'resolved') {
      resolved += 1
      if (issue.resolved_at && new Date(issue.resolved_at).getTime() > now - 30 * DAY) resolvedLast30 += 1
    } else {
      active += 1
    }

    if (issue.acknowledged_at) {
      acknowledged += 1
      responseMsTotal += Math.max(0, new Date(issue.acknowledged_at).getTime() - new Date(issue.first_reported_at).getTime())
    }
  }

  return {
    total: issues.length,
    active,
    resolved,
    resolved_last_30: resolvedLast30,
    acknowledged,
    avg_response_ms: acknowledged > 0 ? responseMsTotal / acknowledged : null
  }
}

// Official responses on public issues. The admin who wrote one (admin_id) is never read.
async function loadResponses(now) {
  const visibleIssue = [{ model: Cluster, as: 'cluster', attributes: [], required: true, where: VISIBLE_ISSUE }]

  const [total, last30] = await Promise.all([
    OfficialResponse.count({ include: visibleIssue }),
    OfficialResponse.count({ include: visibleIssue, where: { created_at: { [Op.gt]: new Date(now - 30 * DAY) } } })
  ])

  return { total, last_30: last30 }
}

// Trending = unresolved issues with the most new reports this week, then the most me-toos, then the most reports
async function loadTrending(now) {
  const [issues, thisWeek, lastWeek] = await Promise.all([
    Cluster.findAll({
      attributes: ['id', 'title', 'category', 'target', 'status', 'building_id', 'report_count', 'avg_sentiment', 'first_reported_at', 'supporter_count'],
      where: { ...VISIBLE_ISSUE, status: { [Op.ne]: 'resolved' } },
      include: [{ model: Building, as: 'building', attributes: ['name'], required: false }]
    }),
    postsPerIssue({ created_at: { [Op.gt]: new Date(now - 7 * DAY) } }),
    postsPerIssue({ created_at: { [Op.lte]: new Date(now - 7 * DAY), [Op.gt]: new Date(now - 14 * DAY) } })
  ])

  return issues
    .map((instance) => {
      const row = instance.get({ plain: true })

      return {
        ...row,
        building_name: row.building ? row.building.name : null,
        this_week: thisWeek.get(row.id) || 0,
        last_week: lastWeek.get(row.id) || 0
      }
    })
    .sort(
      (a, b) =>
        b.this_week - a.this_week ||
        b.supporter_count - a.supporter_count ||
        b.report_count - a.report_count ||
        (a.id < b.id ? 1 : -1)
    )
    .slice(0, TRENDING_LIMIT)
}

async function loadLatest() {
  const found = await Post.findAll({
    attributes: ['id', 'category', 'target', 'content', 'sentiment_label', 'created_at', 'upvote_count'],
    where: { status: 'published' },
    include: [{ model: Building, as: 'building', attributes: ['name'], required: false }],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: FEEDBACK_LIMIT
  })

  return found.map((instance) => {
    const row = instance.get({ plain: true })
    return { ...row, building_name: row.building ? row.building.name : null, me_too: row.upvote_count }
  })
}

async function loadRecentResponses() {
  const found = await OfficialResponse.findAll({
    attributes: ['id', 'body', 'created_at'],
    include: [{ model: Cluster, as: 'cluster', attributes: ['id', 'title', 'status'], required: true, where: VISIBLE_ISSUE }],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: RESPONSE_LIMIT
  })

  return found.map((instance) => {
    const row = instance.get({ plain: true })

    return {
      id: row.id,
      body: row.body,
      created_at: row.created_at,
      issue_id: row.cluster.id,
      issue_title: row.cluster.title,
      issue_status: row.cluster.status
    }
  })
}

// ---------------------------------------------------------------
// GET /api/home/overview   (public)
// ---------------------------------------------------------------
router.get('/overview', async (req, res) => {
  const now = Date.now()

  const [f, i, r, openPolls, trending, latest, recent] = await Promise.all([
    loadFeedback(now),
    loadIssues(now),
    loadResponses(now),
    Poll.count({ where: statusWhere('open') }),
    loadTrending(now),
    loadLatest(),
    loadRecentResponses()
  ])

  // The mood of the week: counts are always shown, the average only for a big enough group
  const pulseSmall = f.this_week > 0 && f.this_week < config.minGroupSize
  const pulseAverage = pulseSmall || f.week_avg === null ? null : round(f.week_avg, 3)

  res.setHeader('Cache-Control', 'no-store')

  return res.json({
    generatedAt: new Date().toISOString(),
    minGroupSize: config.minGroupSize,
    counters: {
      feedback: {
        total: f.total,
        thisWeek: f.this_week,
        lastWeek: f.last_week,
        trend: trendFor(f.this_week, f.last_week)
      },
      issues: { total: i.total, active: i.active, resolved: i.resolved, resolvedLast30: i.resolved_last_30 },
      responses: { total: r.total, last30: r.last_30 },
      polls: { open: openPolls }
    },
    pulse: {
      posts: f.this_week,
      positive: f.positive,
      neutral: f.neutral,
      negative: f.negative,
      avgSentiment: pulseAverage,
      sentiment: sentimentLabel(pulseAverage),
      small: pulseSmall
    },
    accountability: {
      acknowledged: i.acknowledged,
      acknowledgedShare: i.total > 0 ? round((i.acknowledged / i.total) * 100, 0) : null,
      resolutionRate: i.total > 0 ? round((i.resolved / i.total) * 100, 0) : null,
      averageResponseMs: i.avg_response_ms === null ? null : Math.round(i.avg_response_ms)
    },
    trendingIssues: trending.map((row) => {
      const average = round(row.avg_sentiment, 3)

      return {
        id: row.id,
        title: row.title,
        category: row.category,
        target: row.target,
        status: row.status,
        building: row.building_id ? { id: row.building_id, name: row.building_name } : null,
        reports: row.report_count,
        thisWeek: row.this_week,
        lastWeek: row.last_week,
        trend: trendFor(row.this_week, row.last_week),
        supporters: row.supporter_count,
        sentiment: sentimentLabel(average),
        firstReportedAt: row.first_reported_at
      }
    }),
    latestFeedback: latest.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      sentiment: row.sentiment_label,
      excerpt: excerpt(row.content, FEEDBACK_EXCERPT),
      buildingName: row.building_name,
      meToo: row.me_too,
      createdAt: row.created_at
    })),
    recentResponses: recent.map((row) => ({
      id: row.id,
      issueId: row.issue_id,
      issueTitle: row.issue_title,
      issueStatus: row.issue_status,
      excerpt: excerpt(row.body, RESPONSE_EXCERPT),
      createdAt: row.created_at
    }))
  })
})

export default router