import pool from './pool.js'
import config from '../config/env.js'
import { authorHash } from '../utils/hmac.js'
import { refreshClusterStats } from '../utils/clusterPost.js'

// H28 check: a status change makes a notification appear for a supporter and for an author,
// the admin who acts gets none, nothing is duplicated, and read marks work.
//
//   node src/db/notificationCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds one test issue straight in the database, calls the real API and
// removes everything at the end.
//   student    = AUTHOR of a post in the issue (follows through the post)
//   moderator  = SUPPORTER (said me too)
//   admin      = SUPPORTER too, and the one who acts (must get nothing for their own actions)

const BASE = `http://localhost:${config.port}/api`
const TITLE = 'Notification check: lab AC'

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
  const found = await pool.query('SELECT id FROM clusters WHERE title = $1', [TITLE])
  const ids = found.rows.map((row) => row.id)

  await pool.query(`DELETE FROM posts WHERE author_hash = 'notifycheck-other'`)

  if (ids.length > 0) {
    await pool.query('DELETE FROM posts WHERE cluster_id = ANY($1::uuid[])', [ids])
    await pool.query('DELETE FROM clusters WHERE id = ANY($1::uuid[])', [ids])
    await pool.query('DELETE FROM notifications WHERE link = ANY($1::text[])', [ids.map((id) => `/issues/${id}`)])
    await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [ids])
  }
}

async function unread(token) {
  const { status, body } = await call('GET', '/notifications/unread-count', token)
  return status === 200 ? body.unreadCount : -1
}

async function run() {
  await removeDemo()

  const building = (await pool.query('SELECT id, department_id FROM buildings ORDER BY code ASC LIMIT 1')).rows[0]

  if (!building) throw new Error('There are no buildings. Run npm run db:reset first.')

  const student = await login('student@students.au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const admin = await login('admin@au.edu.pk')

  // An open issue with two live posts. The first one is written by the student (their real author hash),
  // one hour ago, so it is clearly before every event below.
  const created = await pool.query(
    `INSERT INTO clusters (title, category, target, status, department_id, building_id)
     VALUES ($1, 'facility', 'Notification check', 'open', $2, $3)
     RETURNING id`,
    [TITLE, building.department_id, building.id]
  )
  const issueId = created.rows[0].id

  const posts = [
    [authorHash(student.userId), 'The AC in the lab is broken and the room is hot.', "NOW() - INTERVAL '1 hour'"],
    ['notifycheck-other', 'The lab AC has stopped working again.', "NOW() - INTERVAL '50 minutes'"]
  ]

  for (const [hash, text, when] of posts) {
    await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          building_id, department_id, cluster_id, cluster_checked_at, editable_until, created_at)
       VALUES ($1, 'facility', 'Notification check', 2, $2, 'negative', -0.5, 'published', $3, $4, $5, NOW(), NOW(),
               ${when})`,
      [hash, text, building.id, building.department_id, issueId]
    )
  }

  await pool.query(
    `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, note)
     VALUES ($1, NULL, 'open', 'Issue created from similar reports')`,
    [issueId]
  )
  await refreshClusterStats(pool, issueId)

  // The moderator and the admin say me too (the real API, so the vote rows are real)
  const voteM = await call('POST', `/issues/${issueId}/upvote`, moderator.token)
  const voteA = await call('POST', `/issues/${issueId}/upvote`, admin.token)

  console.log('\nBefore anything happens')
  check(voteM.status === 201 && voteA.status === 201, 'The moderator and the admin said me too')
  check((await call('GET', '/notifications/unread-count')).status === 401, 'The bell count needs a login')
  check((await unread(student.token)) === 0, 'The student author has 0 unread')
  check((await unread(moderator.token)) === 0, 'The moderator supporter has 0 unread')
  check((await unread(admin.token)) === 0, 'The admin has 0 unread')

  console.log('\nA status change')

  const change = await call('PATCH', `/issues/${issueId}/status`, admin.token, { status: 'acknowledged', note: 'We have seen this.' })
  check(change.status === 200, `The admin acknowledges the issue, status ${change.status}`)

  check((await unread(student.token)) === 1, 'The AUTHOR now has 1 unread (the badge appears)')
  check((await unread(moderator.token)) === 1, 'The SUPPORTER now has 1 unread (the badge appears)')
  check((await unread(admin.token)) === 0, 'The admin who made the change gets nothing')

  // Many requests at the same moment must not create duplicates
  await Promise.all([1, 2, 3, 4, 5].map(() => call('GET', '/notifications/unread-count', student.token)))
  check((await unread(student.token)) === 1, 'Five parallel refreshes still give exactly 1 unread')

  const list = await call('GET', '/notifications', student.token)
  const first = list.body.notifications[0]

  check(list.status === 200 && list.body.total === 1, 'The student list has 1 notification')
  check(first.kind === 'status' && first.message.includes('acknowledged') && first.message.includes(TITLE), 'It says the issue was acknowledged')
  check(first.link === `/issues/${issueId}` && first.isRead === false, 'It links to the issue and is unread')
  check(!/hash|author/i.test(JSON.stringify(list.body)), 'The answer has no hash or author field')

  console.log('\nAn official response')

  const reply = await call('POST', `/issues/${issueId}/responses`, admin.token, { body: 'The repair is booked for Friday.' })
  check(reply.status === 201, 'The admin posts an official response')
  check((await unread(student.token)) === 2, 'The author has 2 unread')
  check((await unread(moderator.token)) === 2, 'The supporter has 2 unread')
  check((await unread(admin.token)) === 0, 'The admin still gets nothing')

  const second = await call('GET', '/notifications', student.token)
  check(second.body.notifications[0].kind === 'response', 'The newest notification is the response')
  check(second.body.notifications[0].message.includes('repair is booked'), 'It shows the start of the response')

  console.log('\nMark read')

  const studentFirstId = second.body.notifications[0].id

  const stranger = await call('PATCH', `/notifications/${studentFirstId}/read`, moderator.token)
  check(stranger.status === 404, "Someone else's notification looks like it does not exist")

  const marked = await call('PATCH', `/notifications/${studentFirstId}/read`, student.token)
  check(marked.status === 200 && marked.body.unreadCount === 1, 'The owner marks one as read, 1 unread is left')

  const again = await call('PATCH', `/notifications/${studentFirstId}/read`, student.token)
  check(again.status === 200 && again.body.unreadCount === 1, 'Marking it twice changes nothing')

  const onlyUnread = await call('GET', '/notifications?unread=1', moderator.token)
  check(onlyUnread.body.notifications.length === 2, 'The unread filter lists the moderator 2 notifications')

  const all = await call('POST', '/notifications/read-all', student.token)
  check(all.status === 200 && (await unread(student.token)) === 0, 'Mark all as read gives the student 0 unread')
  check((await unread(moderator.token)) === 2, "The moderator's unread count did not change")

  const bad = await call('GET', '/notifications?limit=0', student.token)
  check(bad.status === 400, 'A bad limit answers 400')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. A status change makes the badge appear.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Notification check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })