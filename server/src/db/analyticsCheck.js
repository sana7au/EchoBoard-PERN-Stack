import pool from './pool.js'
import config from '../config/env.js'

// H31 check: every analytics number matches a manual count.
//
//   node src/db/analyticsCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds a small world inside its OWN department (code ZZ9) straight in the
// database, calls the real API with the department filter on, and compares every number with plain SQL counts.
// Everything is removed at the end.
//
// The test world (all in the ZZ9 department):
//   Issue 1  resolved     3 negative posts. First report 20 d ago, acknowledged 1 d later, resolved 15 d ago.
//   Issue 2  in progress  2 negative posts. First report 10 d ago, acknowledged 12 h later.
//   Issue 3  open         1 positive post, 3 d ago, never acknowledged.
//   2 positive posts of category "course" in no issue, 1 held post and 1 rejected post (never counted).
// Expected: 8 published posts (3 positive, 5 negative), 3 issues (1 resolved, 2 not), resolution rate 33.3,
//   average response 18 h (1 d and 12 h), average resolution 5 d.

const BASE = `http://localhost:${config.port}/api`
const DEPT_CODE = 'ZZ9'
const PREFIX = 'analyticscheck-'
const DAY = 24 * 60 // minutes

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

const near = (a, b, tolerance = 0.001) => typeof a === 'number' && Math.abs(a - b) <= tolerance

async function call(method, path, token) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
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
  const found = await pool.query('SELECT id FROM departments WHERE code = $1', [DEPT_CODE])

  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  if (found.rowCount > 0) {
    const id = found.rows[0].id
    await pool.query('DELETE FROM clusters WHERE department_id = $1', [id])
    await pool.query('DELETE FROM departments WHERE id = $1', [id])
  }
}

async function run() {
  await removeDemo()

  const admin = await login('admin@au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const student = await login('student@students.au.edu.pk')

  const department = (
    await pool.query(`INSERT INTO departments (code, name) VALUES ($1, 'Analytics check department') RETURNING id`, [DEPT_CODE])
  ).rows[0].id

  const addIssue = async (name, status) => {
    const created = await pool.query(
      `INSERT INTO clusters (title, category, target, status, department_id)
       VALUES ($1, 'facility', 'Analytics check', $2, $3)
       RETURNING id`,
      [`Analytics check: ${name}`, status, department]
    )
    return created.rows[0].id
  }

  const addPost = async ({ key, issueId = null, status = 'published', category = 'facility', score, minutesAgo }) => {
    const label = score >= 0.2 ? 'positive' : score <= -0.2 ? 'negative' : 'neutral'

    await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          department_id, cluster_id, cluster_checked_at, editable_until, created_at)
       VALUES ($1, $2, 'Analytics check', 3, $3, $4, $5, $6, $7, $8, NOW(), NOW(),
               NOW() - ($9::int * INTERVAL '1 minute'))`,
      [`${PREFIX}${key}`, category, `Analytics check post ${key}`, label, score, status, department, issueId, minutesAgo]
    )
  }

  const addHistory = async (issueId, oldStatus, newStatus, minutesAgo) => {
    await pool.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_at)
       VALUES ($1, $2, $3, NOW() - ($4::int * INTERVAL '1 minute'))`,
      [issueId, oldStatus, newStatus, minutesAgo]
    )
  }

  const issue1 = await addIssue('resolved', 'resolved')
  await addPost({ key: 'a1', issueId: issue1, score: -0.5, minutesAgo: 20 * DAY })
  await addPost({ key: 'a2', issueId: issue1, score: -0.5, minutesAgo: 20 * DAY - 720 })
  await addPost({ key: 'a3', issueId: issue1, score: -0.5, minutesAgo: 19 * DAY })
  await addHistory(issue1, null, 'open', 20 * DAY)
  await addHistory(issue1, 'open', 'acknowledged', 19 * DAY)
  await addHistory(issue1, 'acknowledged', 'resolved', 15 * DAY)

  const issue2 = await addIssue('in progress', 'in_progress')
  await addPost({ key: 'b1', issueId: issue2, score: -0.5, minutesAgo: 10 * DAY })
  await addPost({ key: 'b2', issueId: issue2, score: -0.5, minutesAgo: 9 * DAY })
  await addHistory(issue2, null, 'open', 10 * DAY)
  await addHistory(issue2, 'open', 'acknowledged', 10 * DAY - 720)
  await addHistory(issue2, 'acknowledged', 'in_progress', 7 * DAY)

  const issue3 = await addIssue('open', 'open')
  await addPost({ key: 'c1', issueId: issue3, score: 0.5, minutesAgo: 3 * DAY })
  await addHistory(issue3, null, 'open', 3 * DAY)

  await addPost({ key: 'u1', category: 'course', score: 0.5, minutesAgo: 4 * DAY })
  await addPost({ key: 'u2', category: 'course', score: 0.5, minutesAgo: 4 * DAY - 60 })
  await addPost({ key: 'h1', status: 'held', score: -0.5, minutesAgo: 2 * DAY })
  await addPost({ key: 'r1', status: 'rejected', score: -0.5, minutesAgo: 2 * DAY })

  const scope = `departmentId=${department}`

  // The manual counts: plain SQL on the tables, written separately from the API
  const manualPosts = (
    await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE sentiment_label = 'positive')::int AS positive,
              COUNT(*) FILTER (WHERE sentiment_label = 'negative')::int AS negative,
              AVG(sentiment_score)::float AS average
       FROM posts
       WHERE department_id = $1 AND status = 'published'`,
      [department]
    )
  ).rows[0]

  const manualStatuses = Object.fromEntries(
    (await pool.query('SELECT status, COUNT(*)::int AS total FROM clusters WHERE department_id = $1 GROUP BY status', [department])).rows.map(
      (row) => [row.status, row.total]
    )
  )

  console.log('\nWho may ask')

  check((await call('GET', '/staff/analytics/summary')).status === 401, 'No login answers 401')
  check((await call('GET', '/staff/analytics/summary', student)).status === 403, 'A student gets 403')
  check((await call('GET', '/staff/analytics/summary', moderator)).status === 403, 'A moderator gets 403 (admin only)')

  console.log('\nSummary against a manual count')

  const summary = await call('GET', `/staff/analytics/summary?${scope}`, admin)
  const s = summary.body

  check(summary.status === 200, 'An admin gets the summary')
  check(s.feedback.total === manualPosts.total && s.feedback.total === 8, `Total feedback is ${manualPosts.total} (held and rejected posts left out)`)
  check(s.feedback.positive === manualPosts.positive && s.feedback.positive === 3, 'Positive feedback matches')
  check(s.feedback.negative === manualPosts.negative && s.feedback.negative === 5, 'Negative feedback matches')
  check(s.feedback.neutral === 0, 'Neutral feedback matches')

  if (s.feedback.total >= s.minGroupSize) {
    check(near(s.feedback.avgSentiment, manualPosts.average), `Average sentiment matches (${manualPosts.average})`)
  } else {
    check(s.feedback.avgSentiment === null && s.feedback.small === true, 'A small group hides the average')
  }

  check(s.issues.total === 3, 'Three issues in scope')
  check(
    s.issues.byStatus.open === (manualStatuses.open || 0) &&
      s.issues.byStatus.acknowledged === (manualStatuses.acknowledged || 0) &&
      s.issues.byStatus.in_progress === (manualStatuses.in_progress || 0) &&
      s.issues.byStatus.resolved === (manualStatuses.resolved || 0),
    'The count per status matches'
  )
  check(s.issues.active === 2 && s.issues.resolved === 1, 'Open issues is 2 and resolved is 1')
  check(s.issues.resolutionRate === 33.3, `Resolution rate is 33.3, got ${s.issues.resolutionRate}`)
  check(s.response.acknowledgedIssues === 2, 'Two issues were acknowledged')
  check(
    near(s.response.averageResponseMs, 18 * 3600000, 10000),
    `Average response time is 18 h, got ${(s.response.averageResponseMs / 3600000).toFixed(2)} h`
  )
  check(
    near(s.response.averageResolutionMs, 5 * 86400000, 10000),
    `Average resolution time is 5 d, got ${(s.response.averageResolutionMs / 86400000).toFixed(2)} d`
  )
  check(!/author|hash/i.test(JSON.stringify(s)), 'The summary has no author or hash field')

  console.log('\nFilters')

  const course = (await call('GET', `/staff/analytics/summary?${scope}&category=course`, admin)).body
  check(course.feedback.total === 2 && course.issues.total === 0, 'category=course: 2 posts and no issue')
  check(
    (course.feedback.total < course.minGroupSize && course.feedback.avgSentiment === null && course.feedback.small) ||
      course.feedback.total >= course.minGroupSize,
    'A group smaller than MIN_GROUP_SIZE hides its average'
  )
  check(course.issues.resolutionRate === null, 'No issues means no resolution rate')

  const negative = (await call('GET', `/staff/analytics/summary?${scope}&sentiment=negative`, admin)).body
  check(negative.feedback.total === 5 && negative.issues.total === 2, 'sentiment=negative: 5 posts and 2 issues')

  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)

  const recent = (await call('GET', `/staff/analytics/summary?${scope}&from=${daysAgo(12)}`, admin)).body
  check(recent.feedback.total === 5 && recent.issues.total === 2, 'from 12 days ago: 5 posts and the 2 newer issues')

  const today = (await call('GET', `/staff/analytics/summary?${scope}&from=${daysAgo(0)}`, admin)).body
  check(today.feedback.total === 0 && today.issues.total === 0, 'from today: nothing')

  for (const [name, path] of [
    ['an unknown category', 'category=bogus'],
    ['an unknown sentiment', 'sentiment=bogus'],
    ['a department id that is not an id', 'departmentId=not-an-id'],
    ['a date that does not exist', 'from=2026-13-40'],
    ['from later than to', 'from=2026-05-02&to=2026-05-01']
  ]) {
    check((await call('GET', `/staff/analytics/summary?${path}`, admin)).status === 400, `${name} answers 400`)
  }

  console.log('\nWeekly trend')

  const trend = await call('GET', `/staff/analytics/trend?${scope}`, admin)
  const weeks = trend.body.weeks

  check(trend.status === 200 && weeks.length === 12, `The default range is 12 weeks, got ${weeks.length}`)

  const manualWeeks = new Map(
    (
      await pool.query(
        `SELECT to_char(date_trunc('week', created_at), 'YYYY-MM-DD') AS week, COUNT(*)::int AS posts
         FROM posts
         WHERE department_id = $1 AND status = 'published'
         GROUP BY 1`,
        [department]
      )
    ).rows.map((row) => [row.week, row.posts])
  )

  check(
    weeks.every((week) => week.posts === (manualWeeks.get(week.weekStart) || 0)),
    'Every week has the same post count as a manual count'
  )
  check(weeks.reduce((sum, week) => sum + week.posts, 0) === 8, 'The weeks add up to 8 posts')
  check(weeks.reduce((sum, week) => sum + week.newIssues, 0) === 3, 'The weeks add up to 3 new issues')
  check(weeks.reduce((sum, week) => sum + week.resolvedIssues, 0) === 1, 'The weeks add up to 1 resolved issue')
  check(
    weeks.every((week) => week.positive + week.neutral + week.negative === week.posts),
    'Positive, neutral and negative add up to the posts of every week'
  )
  check(weeks.every((week, index) => index === 0 || week.weekStart > weeks[index - 1].weekStart), 'The weeks are in order')

  const tooLong = await call('GET', '/staff/analytics/trend?from=2020-01-01&to=2026-01-01', admin)
  check(tooLong.status === 400, 'A range of more than two years answers 400')

  console.log('\nIssues by department')

  const only = (await call('GET', `/staff/analytics/by-department?${scope}`, admin)).body
  const row = only.departments[0]

  check(only.departments.length === 1, 'The department filter leaves one row')
  check(row && row.issues === 3 && row.active === 2 && row.resolved === 1, 'Issues, open and resolved match')
  check(row && row.resolutionRate === 33.3, 'The department resolution rate is 33.3')
  check(row && row.posts === 8, 'The department has 8 published posts')
  check(row && (row.posts >= only.minGroupSize ? near(row.avgSentiment, manualPosts.average) : row.avgSentiment === null), 'The average follows the small-group rule')

  const everyone = (await call('GET', '/staff/analytics/by-department', admin)).body
  check(everyone.departments.some((item) => item.code === DEPT_CODE && item.issues === 3), 'Without a filter every department is listed')

  console.log('\nTop unresolved issues')

  const top = (await call('GET', `/staff/analytics/top-issues?${scope}`, admin)).body
  check(top.issues.length === 2, 'Two unresolved issues (the resolved one is left out)')
  check(
    top.issues[0] && top.issues[0].reports === 2 && top.issues[1] && top.issues[1].reports === 1,
    'The issue with more reports comes first'
  )
  check(top.issues[0] && top.issues[0].daysOpen === 10 && top.issues[0].status === 'in_progress', 'The first issue is 10 days old and in progress')

  const one = (await call('GET', `/staff/analytics/top-issues?${scope}&limit=1`, admin)).body
  check(one.issues.length === 1, 'limit=1 returns one issue')
  check((await call('GET', '/staff/analytics/top-issues?limit=0', admin)).status === 400, 'limit=0 answers 400')
  check((await call('GET', '/staff/analytics/top-issues?limit=21', admin)).status === 400, 'limit=21 answers 400')
  check(!/author|hash/i.test(JSON.stringify(top)), 'The top issues have no author or hash field')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. Every analytics number matches a manual count.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Analytics check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })