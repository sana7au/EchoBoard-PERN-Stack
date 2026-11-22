import pool from './pool.js'
import config from '../config/env.js'
import { refreshClusterStats } from '../utils/clusterPost.js'

// H26 check: the issue API, the stats, me too, merge and split.
//
//   node src/db/issueCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds two test issues straight in the database (author hash prefix
// "issuecheck-"), calls the real API and removes everything at the end.

const BASE = `http://localhost:${config.port}/api`
const PREFIX = 'issuecheck-'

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

const near = (a, b) => Math.abs(a - b) < 0.001

async function call(method, path, token, body) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  const data = await response.json().catch(() => null)
  return { status: response.status, body: data }
}

async function login(email) {
  const { status, body } = await call('POST', '/auth/login', null, { email, password: config.demoPassword })

  if (status !== 200) throw new Error(`Could not log in as ${email} (status ${status}). Run npm run db:reset first.`)

  return body.token
}

async function removeDemo() {
  const issues = await pool.query(
    'SELECT DISTINCT cluster_id FROM posts WHERE author_hash LIKE $1 AND cluster_id IS NOT NULL',
    [`${PREFIX}%`]
  )

  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  if (issues.rowCount > 0) {
    await pool.query('DELETE FROM clusters WHERE id = ANY($1::uuid[])', [issues.rows.map((row) => row.cluster_id)])
  }
}

async function addIssue(building, title, target, status) {
  const created = await pool.query(
    `INSERT INTO clusters (title, category, target, status, department_id, building_id)
     VALUES ($1, 'facility', $2, $3, $4, $5)
     RETURNING id`,
    [title, target, status, building.department_id, building.id]
  )

  return created.rows[0].id
}

// postStatus 'rejected' proves that a post that is no longer live is not counted
async function addPost(building, clusterId, key, daysAgo, score, postStatus = 'published') {
  const label = score >= 0.2 ? 'positive' : score <= -0.2 ? 'negative' : 'neutral'

  const inserted = await pool.query(
    `INSERT INTO posts
       (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
        building_id, department_id, cluster_id, cluster_checked_at, editable_until, created_at)
     VALUES ($1, 'facility', 'Issue check', 3, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW(),
             NOW() - ($9::int * INTERVAL '1 day'))
     RETURNING id`,
    [
      `${PREFIX}${key}`,
      `Issue check post ${key}`,
      label,
      score,
      postStatus,
      building.id,
      building.department_id,
      clusterId,
      daysAgo
    ]
  )

  return inserted.rows[0].id
}

async function run() {
  await removeDemo()

  const buildings = await pool.query('SELECT id, department_id, name FROM buildings ORDER BY code ASC LIMIT 1')
  const building = buildings.rows[0]

  if (!building) throw new Error('There are no buildings. Run npm run db:reset first.')

  const studentToken = await login('student@students.au.edu.pk')
  const moderatorToken = await login('moderator@au.edu.pk')

  // ---- Test data ----
  // Issue A: 3 live posts (1, 2 and 10 days old) and 1 rejected post that must not count.
  //   reports 3, average (-0.6 - 0.4 - 0.2) / 3 = -0.4 (negative), this week 2, last week 1, trend up
  // Issue B: 2 live posts (20 and 21 days old). reports 2, average 0.6 (positive), trend flat
  const issueA = await addIssue(building, 'Issue check A: lab AC', 'Issue check', 'open')
  await addPost(building, issueA, 'a1', 1, -0.6)
  await addPost(building, issueA, 'a2', 2, -0.4)
  await addPost(building, issueA, 'a3', 10, -0.2)
  await addPost(building, issueA, 'a4-rejected', 3, 0.9, 'rejected')

  const issueB = await addIssue(building, 'Issue check B: library wifi', 'Issue check', 'open')
  const b1 = await addPost(building, issueB, 'b1', 20, 0.5)
  const b2 = await addPost(building, issueB, 'b2', 21, 0.7)

  await refreshClusterStats(pool, issueA)
  await refreshClusterStats(pool, issueB)

  console.log('\nList and stats')

  const list = await call('GET', '/issues?limit=50')
  check(list.status === 200, 'GET /api/issues answers 200 without a login')

  const listed = list.body.issues
  const a = listed.find((item) => item.id === issueA)
  const b = listed.find((item) => item.id === issueB)

  check(Boolean(a) && Boolean(b), 'Both test issues are in the list')

  if (a && b) {
    check(a.stats.reports === 3, `Issue A counts 3 reports (the rejected post is left out), got ${a.stats.reports}`)
    check(near(a.stats.avgSentiment, -0.4), `Issue A average sentiment is -0.4, got ${a.stats.avgSentiment}`)
    check(a.stats.sentiment === 'negative', 'Issue A sentiment label is negative')
    check(a.stats.thisWeek === 2 && a.stats.lastWeek === 1, `Issue A: this week 2, last week 1, got ${a.stats.thisWeek} and ${a.stats.lastWeek}`)
    check(a.stats.trend === 'up', 'Issue A trend is up')
    check(Boolean(a.stats.firstReportedAt), 'Issue A has a first-reported date')
    check(b.stats.reports === 2 && near(b.stats.avgSentiment, 0.6), 'Issue B counts 2 reports with average 0.6')
    check(b.stats.sentiment === 'positive' && b.stats.trend === 'flat', 'Issue B is positive and flat')
  }

  // The stored numbers agree with the live ones
  const stored = await pool.query('SELECT report_count, avg_sentiment FROM clusters WHERE id = $1', [issueA])
  check(
    stored.rows[0].report_count === 3 && near(stored.rows[0].avg_sentiment, -0.4),
    'The stored report count and average match the live ones'
  )

  const text = JSON.stringify(list.body)
  check(!/author|hash/i.test(text), 'The answer has no author or hash field')

  console.log('\nDetail')

  const detail = await call('GET', `/issues/${issueA}`)
  check(detail.status === 200, 'GET /api/issues/:id answers 200')
  check(detail.body.posts.length === 3, `The detail lists the 3 live posts, got ${detail.body.posts.length}`)
  check(detail.body.issue.stats.reports === a.stats.reports, 'Detail and list agree on the report count')
  check(Array.isArray(detail.body.history) && Array.isArray(detail.body.responses), 'The detail has history and responses lists')
  check(!/author|hash/i.test(JSON.stringify(detail.body)), 'The detail has no author or hash field')

  const missing = await call('GET', '/issues/00000000-0000-4000-8000-000000000000')
  check(missing.status === 404, 'An unknown issue answers 404')

  console.log('\nFilters and sorting')

  await pool.query(`UPDATE clusters SET status = 'resolved' WHERE id = $1`, [issueB])

  const resolved = await call('GET', '/issues?status=resolved&limit=50')
  const active = await call('GET', '/issues?status=active&limit=50')
  check(resolved.body.issues.some((item) => item.id === issueB), 'status=resolved lists issue B')
  check(!active.body.issues.some((item) => item.id === issueB), 'status=active leaves issue B out')
  check(active.body.issues.some((item) => item.id === issueA), 'status=active lists issue A')

  const bad = await call('GET', '/issues?status=bogus')
  check(bad.status === 400, 'An unknown status answers 400')

  console.log('\nMe too')

  const noLogin = await call('POST', `/issues/${issueA}/upvote`, null)
  check(noLogin.status === 401, 'Me too without a login answers 401')

  const first = await call('POST', `/issues/${issueA}/upvote`, studentToken)
  check(first.status === 201 && first.body.supporters === 1, 'A student says me too, supporters is 1')

  const second = await call('POST', `/issues/${issueA}/upvote`, studentToken)
  check(second.status === 409 && second.body.error.code === 'ALREADY_SUPPORTED', 'A second me too is refused')

  const mine = await call('GET', '/issues?limit=50', studentToken)
  const mineA = mine.body.issues.find((item) => item.id === issueA)
  check(mineA && mineA.supported === true && mineA.supporters === 1, 'The list marks the student as supporter')

  const top = await call('GET', '/issues?sort=supported&limit=50')
  const indexA = top.body.issues.findIndex((item) => item.id === issueA)
  const indexB = top.body.issues.findIndex((item) => item.id === issueB)
  check(indexA !== -1 && indexA < indexB, 'sort=supported puts the issue with a me too first')

  console.log('\nMerge')

  const studentMerge = await call('POST', '/issues/merge', studentToken, { sourceId: issueB, targetId: issueA })
  check(studentMerge.status === 403, 'A student cannot merge issues')

  const sameMerge = await call('POST', '/issues/merge', moderatorToken, { sourceId: issueA, targetId: issueA })
  check(sameMerge.status === 400, 'Merging an issue into itself is refused')

  const closedMerge = await call('POST', '/issues/merge', moderatorToken, { sourceId: issueB, targetId: issueA })
  check(closedMerge.status === 409 && closedMerge.body.error.code === 'ISSUE_RESOLVED', 'A resolved issue cannot be merged')

  await pool.query(`UPDATE clusters SET status = 'open' WHERE id = $1`, [issueB])

  const merged = await call('POST', '/issues/merge', moderatorToken, { sourceId: issueB, targetId: issueA, note: 'Same problem' })
  check(merged.status === 200 && merged.body.movedPosts === 2, `A moderator merges B into A (2 posts moved), status ${merged.status}`)

  const afterMerge = await call('GET', `/issues/${issueA}`)
  check(afterMerge.body.issue.stats.reports === 5, `Issue A now counts 5 reports, got ${afterMerge.body.issue.stats.reports}`)
  check((await call('GET', `/issues/${issueB}`)).status === 404, 'Issue B is gone')

  const auditMerge = await pool.query(`SELECT details FROM audit_logs WHERE action = 'merge_issues' AND entity_id = $1`, [issueA])
  check(auditMerge.rowCount === 1 && !/author|hash/i.test(JSON.stringify(auditMerge.rows[0].details)), 'The merge is in the audit log without any author')

  console.log('\nSplit')

  const studentSplit = await call('POST', `/issues/${issueA}/split`, studentToken, { postIds: [b1, b2] })
  check(studentSplit.status === 403, 'A student cannot split an issue')

  const foreign = await call('POST', `/issues/${issueA}/split`, moderatorToken, { postIds: ['00000000-0000-4000-8000-000000000000'] })
  check(foreign.status === 400, 'A post that is not in the issue is refused')

  const everyPost = (await call('GET', `/issues/${issueA}`)).body.posts.map((post) => post.id)
  const everything = await call('POST', `/issues/${issueA}/split`, moderatorToken, { postIds: everyPost })
  check(everything.status === 400, 'Moving every post is refused (one must stay in the original issue)')

  const split = await call('POST', `/issues/${issueA}/split`, moderatorToken, { postIds: [b1, b2], note: 'Different problem' })
  check(split.status === 201 && split.body.movedPosts === 2, `A moderator splits 2 posts out, status ${split.status}`)

  if (split.status === 201) {
    const original = await call('GET', `/issues/${issueA}`)
    const created = await call('GET', `/issues/${split.body.issueId}`)

    check(original.body.issue.stats.reports === 3, `The original issue is back to 3 reports, got ${original.body.issue.stats.reports}`)
    check(created.body.issue.stats.reports === 2 && created.body.issue.status === 'open', 'The new issue has the 2 moved posts and is open')
    check(created.body.history.length === 1 && created.body.history[0].oldStatus === null, 'The new issue has its first history row')

    const storedNew = await pool.query('SELECT report_count FROM clusters WHERE id = $1', [split.body.issueId])
    check(storedNew.rows[0].report_count === 2, 'The stored count of the new issue matches')
  }

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The issue numbers match the posts inside each issue.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Issue check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })