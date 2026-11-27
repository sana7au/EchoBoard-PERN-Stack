import pool from './pool.js'
import config from '../config/env.js'

// H36 check: the Home overview is public, anonymous, correct and fast.
//
//   node src/db/homeCheck.js
//
// The server must be running (npm run dev). Run it from the server folder. It builds a small world inside its OWN
// department (code ZZ5) straight in the database, calls the real API and compares the counters with plain SQL on
// the whole database. Everything it created is removed at the end.
//
// The test world (all in the ZZ5 department):
//   issue A  acknowledged, 80 published posts this week   -> must be the top trending issue
//   issue B  resolved, 5 posts, 1 response                -> must never be trending
//   issue C  open, ONLY a held post, 1 response           -> must be invisible (no published post), its response too
//   1 long published post (420 letters), 1 held post and 1 rejected post that must never show up

const BASE = `http://localhost:${config.port}/api`
const DEPT_CODE = 'ZZ5'
const PREFIX = 'homecheck-'
const LIMIT_MS = 3000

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

async function loadOverview() {
  const start = performance.now()
  let response

  try {
    response = await fetch(`${BASE}/home/overview`)
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  const body = await response.json().catch(() => null)
  return { status: response.status, body, ms: Math.round(performance.now() - start), headers: response.headers }
}

// Every key name used anywhere in the answer (a post that mentions the word "author" must not trigger a false alarm)
function collectKeys(value, found = new Set()) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectKeys(item, found))
  } else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      found.add(key)
      collectKeys(inner, found)
    }
  }

  return found
}

async function removeDemo() {
  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  const found = await pool.query('SELECT id FROM departments WHERE code = $1', [DEPT_CODE])

  if (found.rowCount > 0) {
    // History rows, votes and responses go with the issues (ON DELETE CASCADE)
    await pool.query('DELETE FROM clusters WHERE department_id = $1', [found.rows[0].id])
    await pool.query('DELETE FROM departments WHERE id = $1', [found.rows[0].id])
  }
}

async function run() {
  await removeDemo()

  const department = (
    await pool.query(`INSERT INTO departments (code, name) VALUES ($1, 'Home check department') RETURNING id`, [DEPT_CODE])
  ).rows[0].id

  const makeIssue = async (title, status) =>
    (
      await pool.query(
        `INSERT INTO clusters (title, category, target, status, department_id)
         VALUES ($1, 'facility', 'Home check', $2, $3)
         RETURNING id`,
        [title, status, department]
      )
    ).rows[0].id

  const issueA = await makeIssue('Home check open issue', 'acknowledged')
  const issueB = await makeIssue('Home check resolved issue', 'resolved')
  const issueC = await makeIssue('Home check hidden issue', 'open')

  // shiftMinutes moves the posts in time: a negative number is the past, a positive number is the future
  // (the newest posts of the world sit a few minutes ahead, so they are the first in a newest-first list)
  const addPosts = (key, count, { clusterId = null, status = 'published', content, shiftMinutes }) =>
    pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          department_id, cluster_id, cluster_checked_at, editable_until, created_at)
       SELECT $1::text || '-' || g::text, 'facility', 'Home check', 3, $2::text || g::text, 'negative', -0.5, $3,
              $4::uuid, $5::uuid, NOW(), NOW(),
              NOW() + ($6::int * INTERVAL '1 minute') - (g * INTERVAL '1 second')
       FROM generate_series(1, $7::int) AS g`,
      [`${PREFIX}${key}`, content, status, department, clusterId, shiftMinutes, count]
    )

  await addPosts('a', 80, { clusterId: issueA, content: 'Home check A post ', shiftMinutes: -10 })
  await addPosts('b', 5, { clusterId: issueB, content: 'Home check B post ', shiftMinutes: -20 })
  await addPosts('long', 1, { content: 'Home check long post '.repeat(20), shiftMinutes: 1 })
  await addPosts('held', 1, { clusterId: issueC, status: 'held', content: 'Home check held post ', shiftMinutes: 2 })
  await addPosts('rejected', 1, { status: 'rejected', content: 'Home check rejected post ', shiftMinutes: 2 })

  const addHistory = (issue, oldStatus, newStatus, minutesAgo) =>
    pool.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_at)
       VALUES ($1, $2, $3, NOW() - ($4::int * INTERVAL '1 minute'))`,
      [issue, oldStatus, newStatus, minutesAgo]
    )

  await addHistory(issueA, null, 'open', 30)
  await addHistory(issueA, 'open', 'acknowledged', 1)
  await addHistory(issueB, null, 'open', 60)
  await addHistory(issueB, 'open', 'acknowledged', 10)
  await addHistory(issueB, 'acknowledged', 'resolved', 5)

  const addResponse = (issue, body, minutesFromNow) =>
    pool.query(
      `INSERT INTO official_responses (cluster_id, body, created_at)
       VALUES ($1, $2, NOW() + ($3::int * INTERVAL '1 minute'))`,
      [issue, body, minutesFromNow]
    )

  await addResponse(issueA, 'Home check response A '.repeat(15), 3)
  await addResponse(issueB, 'Home check response B', -60)
  await addResponse(issueC, 'Home check response C must stay hidden', 4)

  // Manual counts: plain SQL on the tables, written separately from the API
  const published = `EXISTS (SELECT 1 FROM posts p WHERE p.cluster_id = c.id AND p.status = 'published')`

  const manual = (
    await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM posts WHERE status = 'published') AS posts_total,
         (SELECT COUNT(*)::int FROM posts WHERE status = 'published' AND created_at > NOW() - INTERVAL '7 days') AS posts_week,
         (SELECT COUNT(*)::int FROM clusters c WHERE ${published}) AS issues_total,
         (SELECT COUNT(*)::int FROM clusters c WHERE c.status <> 'resolved' AND ${published}) AS issues_active,
         (SELECT COUNT(*)::int FROM clusters c WHERE c.status = 'resolved' AND ${published}) AS issues_resolved,
         (SELECT COUNT(*)::int FROM official_responses r JOIN clusters c ON c.id = r.cluster_id WHERE ${published}) AS responses_total,
         (SELECT COUNT(*)::int FROM polls WHERE status <> 'closed' AND opens_at <= NOW() AND closes_at > NOW()) AS polls_open`
    )
  ).rows[0]

  console.log('\nPublic and fast')

  const result = await loadOverview()
  check(result.status === 200, 'The overview answers 200 with no login')
  check(result.ms < LIMIT_MS, `The overview took ${result.ms} ms (limit ${LIMIT_MS} ms)`)
  check((result.headers.get('cache-control') || '').includes('no-store'), 'The overview is never cached')

  const data = result.body
  const keys = collectKeys(data)
  check(![...keys].some((key) => /hash|author|user|email|password|admin/i.test(key)), 'No field name holds an identity (no author, hash, user, email or admin)')

  console.log('\nThe counters match a manual count')

  const c = data.counters
  check(c.feedback.total === manual.posts_total, `Total feedback is ${manual.posts_total}`)
  check(c.feedback.thisWeek === manual.posts_week, `Feedback this week is ${manual.posts_week}`)
  check(['up', 'down', 'flat'].includes(c.feedback.trend), 'The feedback trend is up, down or flat')
  check(c.issues.total === manual.issues_total, `Issues in all: ${manual.issues_total} (issue C has no published post, so it is not counted)`)
  check(c.issues.active === manual.issues_active && c.issues.resolved === manual.issues_resolved, `${manual.issues_active} open and ${manual.issues_resolved} resolved`)
  check(c.issues.resolvedLast30 >= 1 && c.issues.resolvedLast30 <= c.issues.resolved, 'Fixed in the last 30 days counts the test issue')
  check(c.responses.total === manual.responses_total, `Official responses: ${manual.responses_total} (the response of issue C is not counted)`)
  check(c.polls.open === manual.polls_open, `Open polls: ${manual.polls_open}`)

  console.log('\nThe mood of the week')

  const p = data.pulse
  check(p.posts === manual.posts_week, 'The mood covers the same posts as the weekly counter')
  check(p.positive + p.neutral + p.negative === p.posts, 'Positive, neutral and negative add up to the posts')
  check(
    p.small === (p.posts > 0 && p.posts < config.minGroupSize),
    `The small-group flag follows MIN_GROUP_SIZE (${config.minGroupSize})`
  )
  check(
    p.posts >= config.minGroupSize ? typeof p.avgSentiment === 'number' : p.avgSentiment === null,
    'The average is hidden for a small group and shown for a big one'
  )

  console.log('\nAccountability')

  const a = data.accountability
  check(a.acknowledged >= 2, 'The acknowledged issues of the test world are counted')
  check(a.acknowledgedShare !== null && a.acknowledgedShare >= 0 && a.acknowledgedShare <= 100, 'The acknowledged share is a percentage')
  check(a.resolutionRate === Math.round((manual.issues_resolved / manual.issues_total) * 100), 'The resolution rate matches resolved divided by all issues')
  check(typeof a.averageResponseMs === 'number' && a.averageResponseMs >= 0, 'The average response time is a number')

  console.log('\nTrending issues')

  const trending = data.trendingIssues
  check(trending.length > 0 && trending.length <= 4, `At most 4 trending issues, got ${trending.length}`)
  check(trending[0] && trending[0].id === issueA, 'The issue with 80 new reports is first')
  check(trending[0] && trending[0].reports === 80 && trending[0].thisWeek === 80, 'It shows 80 reports and 80 this week')
  check(trending[0] && trending[0].trend === 'up' && trending[0].sentiment === 'negative', 'It is rising and negative')
  check(trending.every((issue) => issue.status !== 'resolved'), 'No resolved issue is trending')
  check(!trending.some((issue) => issue.id === issueB || issue.id === issueC), 'The resolved issue and the hidden issue are not trending')
  check(trending.every((issue, index) => index === 0 || issue.thisWeek <= trending[index - 1].thisWeek), 'Sorted by new reports this week')

  console.log('\nLatest feedback')

  const latest = data.latestFeedback
  check(latest.length === 5, 'Five posts are listed')
  check(latest[0] && latest[0].excerpt.startsWith('Home check long post'), 'The newest published post is first')
  check(latest[0] && Array.from(latest[0].excerpt).length <= 220 && latest[0].excerpt.endsWith('...'), 'A long post is cut to 220 letters with ...')
  check(!latest.some((post) => /held post|rejected post/.test(post.excerpt)), 'Held and rejected posts never appear')
  check(latest.every((post) => typeof post.meToo === 'number' && ['positive', 'neutral', 'negative'].includes(post.sentiment)), 'Every post has a me-too count and a sentiment')

  console.log('\nOfficial responses')

  const recent = data.recentResponses
  check(recent.length > 0 && recent.length <= 4, `At most 4 responses, got ${recent.length}`)
  check(recent[0] && recent[0].issueId === issueA, 'The newest response (issue A) is first')
  check(recent[0] && Array.from(recent[0].excerpt).length <= 260 && recent[0].excerpt.endsWith('...'), 'A long response is cut to 260 letters with ...')
  check(!recent.some((item) => item.issueId === issueC), 'The response of the hidden issue never appears')
  check(recent.every((item) => item.issueTitle && item.issueStatus), 'Every response names its issue and status')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The Home overview is public, anonymous, correct and fast.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Home check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })