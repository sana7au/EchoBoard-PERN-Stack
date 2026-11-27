import pool from './pool.js'
import config from '../config/env.js'

// H32 check: cells under MIN_GROUP_SIZE are hidden, and the drawer lists exactly the posts of a cell.
//
//   node src/db/heatmapCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds a small world inside its OWN department (code ZZ8) straight in the
// database, calls the real API and compares the answers with plain SQL. Everything is removed at the end.
//
// The test world (all in the ZZ8 department):
//   last week       5 negative "facility" posts + 2 positive "course" posts = 7 posts   (shown)
//   two weeks ago   4 negative "facility" posts                                          (hidden)
//   plus 1 held post and 1 rejected post last week (never counted)
// MIN_GROUP_SIZE must be 5, 6 or 7 for this check (the default is 5).

const BASE = `http://localhost:${config.port}/api`
const DEPT_CODE = 'ZZ8'
const PREFIX = 'heatmapcheck-'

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
  await pool.query('DELETE FROM departments WHERE code = $1', [DEPT_CODE])
}

async function run() {
  const min = config.minGroupSize

  if (min < 5 || min > 7) {
    throw new Error('MIN_GROUP_SIZE must be 5, 6 or 7 for this check. Set it back to 5 in server/.env.')
  }

  await removeDemo()

  const admin = await login('admin@au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const student = await login('student@students.au.edu.pk')

  const department = (
    await pool.query(`INSERT INTO departments (code, name) VALUES ($1, 'Heatmap check department') RETURNING id`, [DEPT_CODE])
  ).rows[0].id

  // weeksBack 1 = last week, 2 = two weeks ago. Posts sit between Tuesday and Sunday of that week.
  const addPosts = async ({ key, count, category, score, status = 'published', weeksBack }) => {
    const label = score >= 0.2 ? 'positive' : score <= -0.2 ? 'negative' : 'neutral'

    await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          department_id, cluster_checked_at, editable_until, created_at)
       SELECT $1::text || '-' || g::text, $2, 'Heatmap check', 3, 'Heatmap check post ' || g::text, $3,
              $4::double precision, $5, $6::uuid, NOW(), NOW(),
              date_trunc('week', NOW()) - ($7::int * INTERVAL '1 week') + INTERVAL '1 day' + (g * INTERVAL '1 hour')
       FROM generate_series(1, $8::int) AS g`,
      [`${PREFIX}${key}`, category, label, score, status, department, weeksBack, count]
    )
  }

  await addPosts({ key: 'a-fac', count: 5, category: 'facility', score: -0.5, weeksBack: 1 })
  await addPosts({ key: 'a-course', count: 2, category: 'course', score: 0.5, weeksBack: 1 })
  await addPosts({ key: 'b-fac', count: 4, category: 'facility', score: -0.5, weeksBack: 2 })
  await addPosts({ key: 'h', count: 1, category: 'facility', score: -0.5, status: 'held', weeksBack: 1 })
  await addPosts({ key: 'r', count: 1, category: 'facility', score: -0.5, status: 'rejected', weeksBack: 1 })

  const weekOf = async (weeksBack) =>
    (
      await pool.query(
        `SELECT to_char(date_trunc('week', NOW()) - ($1::int * INTERVAL '1 week'), 'YYYY-MM-DD') AS week`,
        [weeksBack]
      )
    ).rows[0].week

  const lastWeek = await weekOf(1)
  const twoWeeksAgo = await weekOf(2)
  const scope = `departmentId=${department}`

  // Manual counts: plain SQL on the table, written separately from the API
  const manual = (
    await pool.query(
      `SELECT COUNT(*)::int AS total, AVG(sentiment_score)::float AS average
       FROM posts
       WHERE department_id = $1 AND status = 'published'
         AND created_at >= date_trunc('week', NOW()) - INTERVAL '1 week'
         AND created_at < date_trunc('week', NOW())`,
      [department]
    )
  ).rows[0]

  const manualIds = new Set(
    (
      await pool.query(
        `SELECT id FROM posts
         WHERE department_id = $1 AND status = 'published'
           AND created_at >= date_trunc('week', NOW()) - INTERVAL '1 week'
           AND created_at < date_trunc('week', NOW())`,
        [department]
      )
    ).rows.map((row) => row.id)
  )

  console.log('\nWho may ask')

  for (const path of ['/staff/analytics/heatmap', `/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}`]) {
    check((await call(path)).status === 401, `No login answers 401 (${path.split('?')[0]})`)
    check((await call(path, student)).status === 403, 'A student gets 403')
    check((await call(path, moderator)).status === 403, 'A moderator gets 403 (admin only)')
  }

  console.log('\nThe grid')

  const grid = await call(`/staff/analytics/heatmap?${scope}`, admin)
  check(grid.status === 200, 'An admin gets the heatmap')

  const body = grid.body
  check(body.weeks.length === 12, `The default range is 12 weeks, got ${body.weeks.length}`)
  check(body.rows.length === 1 && body.rows[0].name === 'Heatmap check department', 'The department filter leaves one row')
  check(body.departments.some((item) => item.code === DEPT_CODE), 'The department list is always complete')
  check(body.rows[0].cells.length === body.weeks.length, 'The row has one cell per week')

  const cellOf = (weekStart) => body.rows[0].cells.find((item) => item.weekStart === weekStart)
  const shown = cellOf(lastWeek)
  const hidden = cellOf(twoWeeksAgo)

  check(Boolean(shown) && shown.small === false && shown.posts === 7, `Last week shows 7 posts (held and rejected left out), got ${shown && shown.posts}`)
  check(Boolean(shown) && near(shown.avgSentiment, manual.average), `Last week average matches the manual average (${manual.average.toFixed(3)})`)
  check(Boolean(shown) && shown.sentiment === 'negative', 'Last week is labeled negative')

  check(Boolean(hidden) && hidden.small === true, 'Two weeks ago (4 posts) is hidden')
  check(Boolean(hidden) && hidden.avgSentiment === null && hidden.posts === null, 'A hidden cell sends no average and no post count')
  check(body.hiddenCells === 1, `Exactly 1 cell is hidden, got ${body.hiddenCells}`)

  const empty = body.rows[0].cells.find((item) => item.weekStart !== lastWeek && item.weekStart !== twoWeeksAgo)
  check(Boolean(empty) && empty.posts === 0 && empty.small === false && empty.avgSentiment === null, 'An empty week is not hidden, it is empty')

  console.log('\nFilters')

  const facility = (await call(`/staff/analytics/heatmap?${scope}&category=facility`, admin)).body
  const facilityCell = facility.rows[0].cells.find((item) => item.weekStart === lastWeek)
  check(facilityCell.posts === 5 && near(facilityCell.avgSentiment, -0.5), 'category=facility: 5 posts, average -0.5')

  const course = (await call(`/staff/analytics/heatmap?${scope}&category=course`, admin)).body
  check(course.rows[0].cells.find((item) => item.weekStart === lastWeek).small === true, 'category=course: 2 posts, hidden')

  for (const [name, path] of [
    ['an unknown category', 'category=bogus'],
    ['a department id that is not an id', 'departmentId=not-an-id'],
    ['from later than to', 'from=2026-05-02&to=2026-05-01'],
    ['a range of more than a year', 'from=2020-01-01&to=2026-01-01']
  ]) {
    check((await call(`/staff/analytics/heatmap?${path}`, admin)).status === 400, `${name} answers 400`)
  }

  check(!/author|hash/i.test(JSON.stringify(body)), 'The heatmap has no author or hash field')

  console.log('\nThe drawer')

  const drawer = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}`, admin)
  check(drawer.status === 200, 'The shown cell opens')
  check(drawer.body.total === 7 && drawer.body.posts.length === 7, 'The drawer lists the 7 posts of the cell')
  check(
    drawer.body.posts.every((post) => manualIds.has(post.id)) && drawer.body.posts.length === manualIds.size,
    'The drawer lists exactly the posts of a manual count (no held, no rejected, none from another week)'
  )
  check(near(drawer.body.avgSentiment, manual.average), 'The drawer average matches the cell')
  check(drawer.body.weekStart === lastWeek && drawer.body.department.name === 'Heatmap check department', 'The drawer says which cell it shows')
  check(!/author|hash/i.test(JSON.stringify(drawer.body)), 'The drawer has no author or hash field')

  const dates = drawer.body.posts.map((post) => Date.parse(post.createdAt))
  check(dates.every((time, index) => index === 0 || time <= dates[index - 1]), 'The posts are newest first')

  const firstPage = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}&limit=3`, admin)
  check(firstPage.body.posts.length === 3 && firstPage.body.hasMore === true, 'limit=3 gives 3 posts and says there are more')

  const lastPage = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}&limit=3&offset=6`, admin)
  check(lastPage.body.posts.length === 1 && lastPage.body.hasMore === false, 'offset=6 gives the last post and no more')

  const onlyFacility = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}&category=facility`, admin)
  check(onlyFacility.body.total === 5 && onlyFacility.body.posts.every((post) => post.category === 'facility'), 'category=facility lists the 5 facility posts')

  const blockedFilter = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${lastWeek}&category=course`, admin)
  check(blockedFilter.status === 403 && blockedFilter.body.error.code === 'SMALL_GROUP', 'A filter that leaves fewer than the minimum is refused')

  console.log('\nHidden cells cannot be opened')

  const small = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${twoWeeksAgo}`, admin)
  check(small.status === 403 && small.body.error.code === 'SMALL_GROUP', 'The hidden cell answers 403 SMALL_GROUP')
  check(!JSON.stringify(small.body).includes('Heatmap check post'), 'The refusal contains no post text')

  const none = await call(`/staff/analytics/heatmap/posts?cellDepartment=${department}&weekStart=${await weekOf(20)}`, admin)
  check(none.status === 403, 'An empty week answers 403 too')

  console.log('\nBad requests')

  for (const [name, path] of [
    ['a missing week', `cellDepartment=${department}`],
    ['a date that does not exist', `cellDepartment=${department}&weekStart=2026-13-40`],
    ['a department that is not an id', `cellDepartment=nope&weekStart=${lastWeek}`],
    ['limit=0', `cellDepartment=${department}&weekStart=${lastWeek}&limit=0`],
    ['limit=51', `cellDepartment=${department}&weekStart=${lastWeek}&limit=51`]
  ]) {
    check((await call(`/staff/analytics/heatmap/posts?${path}`, admin)).status === 400, `${name} answers 400`)
  }

  check(
    (await call(`/staff/analytics/heatmap/posts?cellDepartment=00000000-0000-4000-8000-000000000000&weekStart=${lastWeek}`, admin)).status === 404,
    'A department that does not exist answers 404'
  )

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. Small cells are hidden and the drawer lists the right posts.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Heatmap check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })