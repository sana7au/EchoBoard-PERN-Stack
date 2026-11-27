import { Router } from 'express'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { sentimentLabel } from '../utils/analytics.js'
import { EFFECTIVE_STATUS } from '../utils/pollResults.js'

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

const HAS_PUBLISHED_POST = `EXISTS (SELECT 1 FROM posts hp WHERE hp.cluster_id = c.id AND hp.status = 'published')`

const FEEDBACK_SQL = `
  SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS this_week,
         COUNT(*) FILTER (
           WHERE created_at <= NOW() - INTERVAL '7 days' AND created_at > NOW() - INTERVAL '14 days'
         )::int AS last_week,
         COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days' AND sentiment_label = 'positive')::int AS positive,
         COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days' AND sentiment_label = 'neutral')::int AS neutral,
         COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days' AND sentiment_label = 'negative')::int AS negative,
         (AVG(sentiment_score) FILTER (WHERE created_at > NOW() - INTERVAL '7 days'))::double precision AS week_avg
  FROM posts
  WHERE status = 'published'`

// Issue counts and the accountability numbers. The response time runs from the first published report
// to the FIRST Acknowledged history row (plan Section 7.5), like the analytics and the timeline.
const ISSUES_SQL = `
  WITH scope AS (
    SELECT c.id, c.status, s.first_reported_at, h.acknowledged_at, h.resolved_at
    FROM clusters c
    JOIN LATERAL (
      SELECT COUNT(*)::int AS reports, MIN(p.created_at) AS first_reported_at
      FROM posts p
      WHERE p.cluster_id = c.id AND p.status = 'published'
    ) s ON s.reports > 0
    LEFT JOIN LATERAL (
      SELECT MIN(sh.changed_at) FILTER (WHERE sh.new_status = 'acknowledged') AS acknowledged_at,
             MAX(sh.changed_at) FILTER (WHERE sh.new_status = 'resolved') AS resolved_at
      FROM cluster_status_history sh
      WHERE sh.cluster_id = c.id
    ) h ON TRUE
  )
  SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status <> 'resolved')::int AS active,
         COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
         COUNT(*) FILTER (WHERE status = 'resolved' AND resolved_at > NOW() - INTERVAL '30 days')::int AS resolved_last_30,
         COUNT(*) FILTER (WHERE acknowledged_at IS NOT NULL)::int AS acknowledged,
         (AVG(GREATEST(0, EXTRACT(EPOCH FROM (acknowledged_at - first_reported_at)) * 1000))
           FILTER (WHERE acknowledged_at IS NOT NULL))::double precision AS avg_response_ms
  FROM scope`

const RESPONSES_SQL = `
  SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE r.created_at > NOW() - INTERVAL '30 days')::int AS last_30
  FROM official_responses r
  JOIN clusters c ON c.id = r.cluster_id
  WHERE ${HAS_PUBLISHED_POST}`

const POLLS_SQL = `
  SELECT COUNT(*)::int AS open
  FROM polls p
  WHERE ${EFFECTIVE_STATUS} = 'open'`

// Trending = unresolved issues with the most new reports this week, then the most me-toos, then the most reports
const TRENDING_SQL = `
  SELECT c.id, c.title, c.category, c.target, c.status, c.building_id, b.name AS building_name,
         s.reports, s.avg_sentiment, s.first_reported_at, s.this_week, s.last_week, v.supporters
  FROM clusters c
  LEFT JOIN buildings b ON b.id = c.building_id
  JOIN LATERAL (
    SELECT COUNT(*)::int AS reports,
           (AVG(p.sentiment_score))::double precision AS avg_sentiment,
           MIN(p.created_at) AS first_reported_at,
           COUNT(*) FILTER (WHERE p.created_at > NOW() - INTERVAL '7 days')::int AS this_week,
           COUNT(*) FILTER (
             WHERE p.created_at <= NOW() - INTERVAL '7 days' AND p.created_at > NOW() - INTERVAL '14 days'
           )::int AS last_week
    FROM posts p
    WHERE p.cluster_id = c.id AND p.status = 'published'
  ) s ON s.reports > 0
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS supporters FROM cluster_votes cv WHERE cv.cluster_id = c.id
  ) v ON TRUE
  WHERE c.status <> 'resolved'
  ORDER BY s.this_week DESC, v.supporters DESC, s.reports DESC, c.id DESC
  LIMIT $1`

const LATEST_SQL = `
  SELECT p.id, p.category, p.target, p.content, p.sentiment_label, p.created_at, b.name AS building_name,
         (SELECT COUNT(*)::int FROM post_votes pv WHERE pv.post_id = p.id) AS me_too
  FROM posts p
  LEFT JOIN buildings b ON b.id = p.building_id
  WHERE p.status = 'published'
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT $1`

// The admin who wrote a response (admin_id) is never read
const RECENT_SQL = `
  SELECT r.id, r.body, r.created_at, c.id AS issue_id, c.title AS issue_title, c.status AS issue_status
  FROM official_responses r
  JOIN clusters c ON c.id = r.cluster_id
  WHERE ${HAS_PUBLISHED_POST}
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT $1`

// ---------------------------------------------------------------
// GET /api/home/overview   (public)
// ---------------------------------------------------------------
router.get('/overview', async (req, res) => {
  const [feedback, issues, responses, polls, trending, latest, recent] = await Promise.all([
    pool.query(FEEDBACK_SQL),
    pool.query(ISSUES_SQL),
    pool.query(RESPONSES_SQL),
    pool.query(POLLS_SQL),
    pool.query(TRENDING_SQL, [TRENDING_LIMIT]),
    pool.query(LATEST_SQL, [FEEDBACK_LIMIT]),
    pool.query(RECENT_SQL, [RESPONSE_LIMIT])
  ])

  const f = feedback.rows[0]
  const i = issues.rows[0]
  const r = responses.rows[0]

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
      polls: { open: polls.rows[0].open }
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
    trendingIssues: trending.rows.map((row) => {
      const average = round(row.avg_sentiment, 3)

      return {
        id: row.id,
        title: row.title,
        category: row.category,
        target: row.target,
        status: row.status,
        building: row.building_id ? { id: row.building_id, name: row.building_name } : null,
        reports: row.reports,
        thisWeek: row.this_week,
        lastWeek: row.last_week,
        trend: trendFor(row.this_week, row.last_week),
        supporters: row.supporters,
        sentiment: sentimentLabel(average),
        firstReportedAt: row.first_reported_at
      }
    }),
    latestFeedback: latest.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      sentiment: row.sentiment_label,
      excerpt: excerpt(row.content, FEEDBACK_EXCERPT),
      buildingName: row.building_name,
      meToo: row.me_too,
      createdAt: row.created_at
    })),
    recentResponses: recent.rows.map((row) => ({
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