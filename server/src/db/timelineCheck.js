import pool from './pool.js'
import config from '../config/env.js'

// H30 check: response and resolution time, the Wall of fixes order, the duplicate panel and the merge.
//
//   node src/db/timelineCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds test issues straight in the database (titles start with
// "Timeline check"), calls the real API and removes everything at the end.

const BASE = `http://localhost:${config.port}/api`
const TITLE_PREFIX = 'Timeline check'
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

  return { token: body.token, userId: body.user.id }
}

async function removeDemo() {
  const found = await pool.query(`SELECT id FROM clusters WHERE title LIKE $1`, [`${TITLE_PREFIX}%`])
  const ids = found.rows.map((row) => row.id)

  await pool.query(`DELETE FROM posts WHERE author_hash LIKE 'timelinecheck-%'`)

  if (ids.length > 0) {
    await pool.query('DELETE FROM posts WHERE cluster_id = ANY($1::uuid[])', [ids])
    await pool.query('DELETE FROM clusters WHERE id = ANY($1::uuid[])', [ids])
    await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [ids])
  }
}

async function addIssue(building, name, status) {
  const created = await pool.query(
    `INSERT INTO clusters (title, category, target, status, department_id, building_id)
     VALUES ($1, 'facility', $2, $3, $4, $5)
     RETURNING id`,
    [`${TITLE_PREFIX}: ${name}`, 'Timeline check', status, building.department_id, building.id]
  )

  return created.rows[0].id
}

async function addPost(building, issueId, key, text, minutesAgo) {
  await pool.query(
    `INSERT INTO posts
       (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
        building_id, department_id, cluster_id, cluster_checked_at, editable_until, created_at)
     VALUES ($1, 'facility', 'Timeline check', 2, $2, 'negative', -0.5, 'published', $3, $4, $5, NOW(), NOW(),
             NOW() - ($6::int * INTERVAL '1 minute'))`,
    [`timelinecheck-${key}`, text, building.id, building.department_id, issueId, minutesAgo]
  )
}

async function addHistory(issueId, oldStatus, newStatus, minutesAgo, staffId) {
  await pool.query(
    `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, changed_by, changed_at)
     VALUES ($1, $2, $3, $4, NOW() - ($5::int * INTERVAL '1 minute'))`,
    [issueId, oldStatus, newStatus, staffId, minutesAgo]
  )
}

const near = (a, b, toleranceMs = 10000) => Math.abs(a - b) <= toleranceMs

async function run() {
  await removeDemo()

  const building = (await pool.query('SELECT id, department_id FROM buildings ORDER BY code ASC LIMIT 1')).rows[0]

  if (!building) throw new Error('There are no buildings. Run npm run db:reset first.')

  const admin = await login('admin@au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const student = await login('student@students.au.edu.pk')

  // ---------------------------------------------------------------
  // Response and resolution time
  // Issue T: first report 5 days ago, acknowledged 4 days ago, answered 3 days ago, resolved 1 day ago.
  //   response time = 1 day, resolution time = 4 days
  // Issue U: resolved earlier (8 days ago), so it comes AFTER T on the Wall of fixes.
  // Issue V: open and never acknowledged, so both times are empty.
  // ---------------------------------------------------------------
  const issueT = await addIssue(building, 'fixed lab', 'resolved')
  await addPost(building, issueT, 't1', 'The lab printer is out of order.', 5 * DAY)
  await addHistory(issueT, null, 'open', 5 * DAY, null)
  await addHistory(issueT, 'open', 'acknowledged', 4 * DAY, admin.userId)
  await addHistory(issueT, 'acknowledged', 'resolved', 1 * DAY, admin.userId)
  await pool.query(
    `INSERT INTO official_responses (cluster_id, admin_id, body, created_at)
     VALUES ($1, $2, 'A technician is booked.', NOW() - ($3::int * INTERVAL '1 minute'))`,
    [issueT, admin.userId, 3 * DAY]
  )

  const issueU = await addIssue(building, 'older fix', 'resolved')
  await addPost(building, issueU, 'u1', 'The corridor light does not work.', 10 * DAY)
  await addHistory(issueU, null, 'open', 10 * DAY, null)
  await addHistory(issueU, 'open', 'acknowledged', 9 * DAY, admin.userId)
  await addHistory(issueU, 'acknowledged', 'resolved', 8 * DAY, admin.userId)

  const issueV = await addIssue(building, 'waiting', 'open')
  await addPost(building, issueV, 'v1', 'The water cooler leaks.', 2 * DAY)
  await addHistory(issueV, null, 'open', 2 * DAY, null)

  console.log('\nResponse and resolution time')

  const detailT = await call('GET', `/issues/${issueT}`)
  const timelineT = detailT.body.issue.timeline

  check(detailT.status === 200, 'The details of a resolved issue load')
  check(
    near(timelineT.responseTimeMs, 1 * DAY * 60000),
    `Response time is 1 day, got ${Math.round(timelineT.responseTimeMs / 3600000)} h`
  )
  check(
    near(timelineT.resolutionTimeMs, 4 * DAY * 60000),
    `Resolution time is 4 days, got ${Math.round(timelineT.resolutionTimeMs / 3600000)} h`
  )
  check(Boolean(timelineT.acknowledgedAt) && Boolean(timelineT.resolvedAt), 'The acknowledged and resolved times are there')
  check(
    detailT.body.history.map((row) => row.newStatus).join() === 'open,acknowledged,resolved',
    'The history comes back in order'
  )
  check(detailT.body.responses.length === 1, 'The official response is there for the timeline')

  const detailV = await call('GET', `/issues/${issueV}`)
  check(
    detailV.body.issue.timeline.responseTimeMs === null && detailV.body.issue.timeline.resolutionTimeMs === null,
    'An issue nobody acknowledged has no response time and no resolution time'
  )

  console.log('\nWall of fixes')

  const fixes = await call('GET', '/issues?status=resolved&sort=resolved&limit=50')
  const order = fixes.body.issues.map((item) => item.id)

  check(fixes.status === 200, 'sort=resolved is accepted')
  check(order.includes(issueT) && order.includes(issueU), 'Both resolved issues are listed')
  check(order.indexOf(issueT) < order.indexOf(issueU), 'The newer fix comes first')
  check(!order.includes(issueV), 'An open issue is not on the wall')

  const listed = fixes.body.issues.find((item) => item.id === issueT)
  check(listed && listed.timeline.resolutionTimeMs !== null, 'The list carries the resolution time for the card')

  // ---------------------------------------------------------------
  // Duplicate review
  // D1 and D2 are about the same problem (the AC in Lab 3), D3 is another one. All in the same building.
  // ---------------------------------------------------------------
  const d1 = await addIssue(building, 'AC one', 'open')
  await addPost(building, d1, 'd1a', 'The AC in Lab 3 is not working, the room is very hot.', 120)
  await addPost(building, d1, 'd1b', 'AC not working in Lab 3 again, it is too hot to study.', 110)

  const d2 = await addIssue(building, 'AC two', 'open')
  await addPost(building, d2, 'd2a', 'Lab 3 AC is broken and the room gets very hot.', 100)
  await addPost(building, d2, 'd2b', 'Lab 3 air conditioner stopped working, too hot inside.', 90)

  const d3 = await addIssue(building, 'projector', 'open')
  await addPost(building, d3, 'd3a', 'The projector in the seminar room keeps flickering during lectures.', 80)

  console.log('\nDuplicate panel')

  check((await call('GET', '/staff/duplicates')).status === 401, 'The panel needs a login')
  check((await call('GET', '/staff/duplicates', student.token)).status === 403, 'A student cannot open it')

  const duplicates = await call('GET', '/staff/duplicates', moderator.token)
  check(duplicates.status === 200, 'A moderator can open it')

  const key = [d1, d2].sort().join()
  const pair = duplicates.body.pairs.find((item) => [item.keep.id, item.merge.id].sort().join() === key)

  check(Boolean(pair), 'The two AC issues are listed as a likely duplicate')

  if (pair) {
    check(pair.similarity >= duplicates.body.minSimilarity, `The similarity score is shown, ${Math.round(pair.similarity * 100)}%`)
    check(pair.keywords.length > 0, `The matching keywords are shown: ${pair.keywords.join(', ')}`)
    check(pair.keep.reports === 2 && pair.merge.reports === 2, 'Both issues show their report counts')
  }

  check(
    !duplicates.body.pairs.some((item) => [item.keep.id, item.merge.id].includes(d3)),
    'The projector issue is not paired with the AC issues'
  )
  check(!JSON.stringify(duplicates.body).match(/author|hash/i), 'The answer has no author or hash field')

  console.log('\nMerge')

  if (pair) {
    const merged = await call('POST', '/issues/merge', moderator.token, {
      sourceId: pair.merge.id,
      targetId: pair.keep.id,
      note: 'Same AC problem'
    })

    check(merged.status === 200 && merged.body.movedPosts === 2, `The smaller issue merges into the larger one (2 posts moved), status ${merged.status}`)

    const after = await call('GET', `/issues/${pair.keep.id}`)
    check(after.body.issue.stats.reports === 4, `The kept issue now counts 4 reports, got ${after.body.issue.stats.reports}`)
    check(after.body.posts.length === 4, 'All 4 posts are inside the kept issue')
    check((await call('GET', `/issues/${pair.merge.id}`)).status === 404, 'The merged issue is gone')

    const again = await call('GET', '/staff/duplicates', moderator.token)
    check(
      !again.body.pairs.some((item) => [item.keep.id, item.merge.id].sort().join() === key),
      'The pair is no longer listed after the merge'
    )
  }

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The timeline numbers and the duplicate review work.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Timeline check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })