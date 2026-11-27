import pool from './pool.js'
import config from '../config/env.js'

// H33 check: the dashboard numbers match manual counts, filters change them, and the page loads in under 3 seconds.
//
//   node src/db/dashboardCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds a test world inside its OWN department (code ZZ7) straight in the
// database, calls the real API and compares the answers with plain SQL. Everything is removed at the end.
//
// The test world (all in the ZZ7 department):
//   600 published posts spread over the last 70 days (so they all fall inside the default 12 weeks)
//   12 issues: 3 open, 3 acknowledged, 3 in progress, 3 resolved. 12 of every 13 posts belong to an issue.
//   The acknowledged, in progress and resolved issues were acknowledged 40 days ago, the resolved ones 20 days ago.
// The default range of the charts is 12 weeks, so the weekly numbers add up to the same totals.

const BASE = `http://localhost:${config.port}/api`
const DEPT_CODE = 'ZZ7'
const PREFIX = 'dashcheck-'
const POSTS = 600
const ISSUES = 12
const LIMIT_MS = 3000
const STATUSES = ['open', 'acknowledged', 'in_progress', 'resolved']

let checks = 0
let failures = 0

function check(ok, text) {
  checks += 1

  if (!ok) {
    failures += 1
    console.log(`  FAIL  ${text}`)
  } else {
    console.log(`  PASS  ${text}`)
  }
}

async function call(path, token) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  const data = await response.json().catch(() => null)
  return { status: response.status, body: data }
}

async function login(email) {
  const response = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: config.demoPassword })
  }).catch(() => null)

  if (!response || response.status !== 200) {
    throw new Error(`Could not log in as ${email}. Is the server running, and did you run npm run db:reset?`)
  }

  const body = await response.json()
  return body.token
}

async function removeDemo() {
  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  const found = await pool.query('SELECT id FROM departments WHERE code = $1', [DEPT_CODE])

  if (found.rowCount > 0) {
    // History rows go with the issues (ON DELETE CASCADE)
    await pool.query('DELETE FROM clusters WHERE department_id = $1', [found.rows[0].id])
    await pool.query('DELETE FROM departments WHERE id = $1', [found.rows[0].id])
  }
}

// The five page requests the dashboard sends at the same moment, and how long they take together
async function timedPage(token, query) {
  const suffix = query ? `?${query}` : ''
  const start = performance.now()

  const results = await Promise.all([
    call(`/staff/analytics/summary${suffix}`, token),
    call(`/staff/analytics/trend${suffix}`, token),
    call(`/staff/analytics/by-department${suffix}`, token),
    call(`/staff/analytics/top-issues?${query ? `${query}&` : ''}limit=5`, token),
    call(`/staff/analytics/heatmap${suffix}`, token)
  ])

  return { ms: Math.round(performance.now() - start), results }
}

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)

async function run() {
  await removeDemo()

  const admin = await login('admin@au.edu.pk')

  const department = (
    await pool.query(`INSERT INTO departments (code, name) VALUES ($1, 'Dashboard check department') RETURNING id`, [DEPT_CODE])
  ).rows[0].id

  // 12 issues, 3 of each status
  const issueIds = []

  for (let index = 0; index < ISSUES; index += 1) {
    const status = STATUSES[index % 4]

    const created = await pool.query(
      `INSERT INTO clusters (title, category, target, status, department_id)
       VALUES ($1, 'facility', 'Dashboard check', $2, $3)
       RETURNING id`,
      [`Dashboard check issue ${index + 1}`, status, department]
    )

    const id = created.rows[0].id
    issueIds.push(id)

    await pool.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_at)
       VALUES ($1, NULL, 'open', NOW() - INTERVAL '60 days')`,
      [id]
    )

    if (status !== 'open') {
      await pool.query(
        `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_at)
         VALUES ($1, 'open', 'acknowledged', NOW() - INTERVAL '40 days')`,
        [id]
      )
    }

    if (status === 'resolved') {
      await pool.query(
        `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_at)
         VALUES ($1, 'acknowledged', 'resolved', NOW() - INTERVAL '20 days')`,
        [id]
      )
    }
  }

  // 600 posts: sentiment from -0.8 to +0.8, the category cycles through the five values,
  // and 12 of every 13 posts belong to one of the issues
  await pool.query(
    `INSERT INTO posts
       (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
        department_id, cluster_id, cluster_checked_at, editable_until, created_at)
     SELECT $1::text || '-' || g::text,
            (ARRAY['facility', 'course', 'event', 'faculty', 'other'])[1 + (g % 5)],
            'Dashboard check',
            3,
            'Dashboard check post ' || g::text,
            CASE WHEN x.s >= 0.2 THEN 'positive' WHEN x.s <= -0.2 THEN 'negative' ELSE 'neutral' END,
            x.s::double precision,
            'published',
            $2::uuid,
            CASE WHEN g % 13 < 12 THEN ($3::uuid[])[1 + (g % 13)] ELSE NULL END,
            NOW(),
            NOW(),
            NOW() - ((g * 7) % 70) * INTERVAL '1 day' - (g % 24) * INTERVAL '1 hour'
     FROM generate_series(1, $4::int) AS g,
          LATERAL (SELECT (((g * 37) % 100) / 50.0 - 1.0) * 0.8 AS s) x`,
    [PREFIX + 'p', department, issueIds, POSTS]
  )

  // Manual counts: plain SQL on the table, written separately from the API
  const manual = (
    await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE sentiment_label = 'positive')::int AS positive,
              COUNT(*) FILTER (WHERE sentiment_label = 'neutral')::int AS neutral,
              COUNT(*) FILTER (WHERE sentiment_label = 'negative')::int AS negative,
              COUNT(*) FILTER (WHERE category = 'facility')::int AS facility,
              AVG(sentiment_score)::float AS average
       FROM posts
       WHERE department_id = $1 AND status = 'published'`,
      [department]
    )
  ).rows[0]

  const scope = `departmentId=${department}`

  console.log('\nThe page loads in under 3 seconds')

  const scoped = await timedPage(admin, scope)
  check(scoped.results.every((item) => item.status === 200), 'All five requests answer 200')
  check(scoped.ms < LIMIT_MS, `All five requests together took ${scoped.ms} ms (limit ${LIMIT_MS} ms)`)

  const everything = await timedPage(admin, '')
  check(everything.results.every((item) => item.status === 200), 'The unfiltered page answers 200 too')
  check(everything.ms < LIMIT_MS, `The unfiltered page took ${everything.ms} ms with all the data in the database (limit ${LIMIT_MS} ms)`)

  console.log('\nThe numbers match a manual count')

  const [summary, trend, byDepartment, top] = scoped.results.map((item) => item.body)

  check(summary.feedback.total === POSTS && manual.total === POSTS, `Total feedback is ${POSTS}`)
  check(
    summary.feedback.positive === manual.positive &&
      summary.feedback.neutral === manual.neutral &&
      summary.feedback.negative === manual.negative,
    `The sentiment split matches (${manual.positive} positive, ${manual.neutral} neutral, ${manual.negative} negative)`
  )
  check(Math.abs(summary.feedback.avgSentiment - manual.average) < 0.001, `The average sentiment matches (${manual.average.toFixed(3)})`)
  check(summary.issues.total === ISSUES && summary.issues.active === 9 && summary.issues.resolved === 3, '12 issues: 9 open, 3 resolved')
  check(summary.issues.resolutionRate === 25, `The resolution rate is 25, got ${summary.issues.resolutionRate}`)
  check(summary.response.acknowledgedIssues === 9, 'Nine issues were acknowledged')
  check(summary.response.averageResponseMs > 0 && summary.response.averageResolutionMs > 0, 'Both average times are numbers')

  check(trend.weeks.length === 12, 'The trend has 12 weeks')
  check(sum(trend.weeks, 'posts') === POSTS, `The weeks add up to ${POSTS} posts`)
  check(sum(trend.weeks, 'positive') === manual.positive && sum(trend.weeks, 'negative') === manual.negative, 'The weekly sentiment split adds up to the totals')
  check(sum(trend.weeks, 'newIssues') === ISSUES, `The weeks add up to ${ISSUES} new issues`)
  check(sum(trend.weeks, 'resolvedIssues') === 3, 'The weeks add up to 3 resolved issues')

  const rowOf = byDepartment.departments.find((item) => item.code === DEPT_CODE)
  check(byDepartment.departments.length === 1 && Boolean(rowOf), 'The department filter leaves one department')
  check(rowOf && rowOf.posts === POSTS && rowOf.issues === ISSUES && rowOf.active === 9 && rowOf.resolved === 3, 'The department chart numbers match')

  check(top.issues.length === 5, 'The top list has 5 issues (limit=5)')
  check(top.issues.every((item) => item.status !== 'resolved'), 'No resolved issue is in the top list')
  check(top.issues.every((item, index) => index === 0 || item.reports <= top.issues[index - 1].reports), 'The top list is sorted by reports')

  console.log('\nFilters update every number')

  const negative = await timedPage(admin, `${scope}&sentiment=negative`)
  const negativeBodies = negative.results.map((item) => item.body)

  check(negativeBodies[0].feedback.total === manual.negative, `sentiment=negative: the cards show ${manual.negative} posts`)
  check(sum(negativeBodies[1].weeks, 'posts') === manual.negative, 'sentiment=negative: the weekly chart adds up to the same number')
  check(negativeBodies[0].feedback.total < summary.feedback.total, 'sentiment=negative: fewer posts than without the filter')

  const facility = await timedPage(admin, `${scope}&category=facility`)
  const facilityBodies = facility.results.map((item) => item.body)

  check(facilityBodies[0].feedback.total === manual.facility, `category=facility: the cards show ${manual.facility} posts`)
  check(sum(facilityBodies[1].weeks, 'posts') === manual.facility, 'category=facility: the weekly chart adds up to the same number')

  const recent = await timedPage(admin, `${scope}&from=${new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10)}`)
  check(recent.results[0].body.feedback.total < POSTS && recent.results[0].body.feedback.total > 0, 'A date range narrows the cards')
  check(
    sum(recent.results[1].body.weeks, 'posts') === recent.results[0].body.feedback.total,
    'The weekly chart adds up to the cards for the same date range'
  )

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The dashboard numbers match and the page is fast.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Dashboard check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })