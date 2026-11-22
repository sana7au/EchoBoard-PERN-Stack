import pool from './pool.js'
import config from '../config/env.js'
import { refreshClusterStats } from '../utils/clusterPost.js'

// H27 check: allowed transitions, history rows, official responses and audit entries.
//
//   node src/db/statusCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds one test issue straight in the database (author hash prefix
// "statuscheck-"), calls the real API and removes everything at the end, including its audit rows.

const BASE = `http://localhost:${config.port}/api`
const PREFIX = 'statuscheck-'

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

  return body.token
}

async function removeDemo() {
  const issues = await pool.query(
    'SELECT DISTINCT cluster_id FROM posts WHERE author_hash LIKE $1 AND cluster_id IS NOT NULL',
    [`${PREFIX}%`]
  )
  const ids = issues.rows.map((row) => row.cluster_id)

  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  if (ids.length > 0) {
    // History rows and responses go with the issue (ON DELETE CASCADE). Audit rows have no foreign key.
    await pool.query('DELETE FROM clusters WHERE id = ANY($1::uuid[])', [ids])
    await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [ids])
  }
}

async function run() {
  await removeDemo()

  const building = (await pool.query('SELECT id, department_id FROM buildings ORDER BY code ASC LIMIT 1')).rows[0]

  if (!building) throw new Error('There are no buildings. Run npm run db:reset first.')

  const adminToken = await login('admin@au.edu.pk')
  const moderatorToken = await login('moderator@au.edu.pk')
  const studentToken = await login('student@students.au.edu.pk')

  // One open issue with two live posts, and the first history row the clustering engine would have written
  const created = await pool.query(
    `INSERT INTO clusters (title, category, target, status, department_id, building_id)
     VALUES ('Status check: lab AC', 'facility', 'Status check', 'open', $1, $2)
     RETURNING id`,
    [building.department_id, building.id]
  )
  const issueId = created.rows[0].id

  for (const key of ['s1', 's2']) {
    await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          building_id, department_id, cluster_id, cluster_checked_at, editable_until)
       VALUES ($1, 'facility', 'Status check', 2, $2, 'negative', -0.5, 'published', $3, $4, $5, NOW(), NOW())`,
      [`${PREFIX}${key}`, `Status check post ${key}`, building.id, building.department_id, issueId]
    )
  }

  await pool.query(
    `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, note)
     VALUES ($1, NULL, 'open', 'Issue created from similar reports')`,
    [issueId]
  )

  await refreshClusterStats(pool, issueId)

  const statusUrl = `/issues/${issueId}/status`

  console.log('\nWho may change a status')

  const noLogin = await call('PATCH', statusUrl, null, { status: 'acknowledged' })
  check(noLogin.status === 401, 'No login answers 401')

  const asStudent = await call('PATCH', statusUrl, studentToken, { status: 'acknowledged' })
  check(asStudent.status === 403, 'A student cannot change a status')

  const asModerator = await call('PATCH', statusUrl, moderatorToken, { status: 'acknowledged' })
  check(asModerator.status === 403, 'A moderator cannot change a status (admin only)')

  console.log('\nValidation and transitions')

  const bogus = await call('PATCH', statusUrl, adminToken, { status: 'bogus' })
  check(bogus.status === 400, 'An unknown status answers 400')

  const skip = await call('PATCH', statusUrl, adminToken, { status: 'in_progress' })
  check(
    skip.status === 409 && skip.body.error.code === 'INVALID_TRANSITION' && skip.body.error.allowed.join() === 'acknowledged',
    'Open cannot skip to In progress (only Acknowledged is allowed)'
  )

  const unknown = await call('PATCH', '/issues/00000000-0000-4000-8000-000000000000/status', adminToken, { status: 'acknowledged' })
  check(unknown.status === 404, 'An unknown issue answers 404')

  const ack = await call('PATCH', statusUrl, adminToken, { status: 'acknowledged', note: 'We have seen this.' })
  check(ack.status === 200 && ack.body.status === 'acknowledged', `Open to Acknowledged works, status ${ack.status}`)
  check(
    ack.status === 200 && ack.body.historyEntry.oldStatus === 'open' && ack.body.historyEntry.byStaff === true,
    'The answer carries the new history row'
  )

  const stored = await pool.query('SELECT status FROM clusters WHERE id = $1', [issueId])
  check(stored.rows[0].status === 'acknowledged', 'The issue row has the new status')

  const same = await call('PATCH', statusUrl, adminToken, { status: 'acknowledged' })
  check(same.status === 409, 'The same status again is refused')

  console.log('\nTwo admins at the same moment')

  const [first, second] = await Promise.all([
    call('PATCH', statusUrl, adminToken, { status: 'in_progress' }),
    call('PATCH', statusUrl, adminToken, { status: 'in_progress' })
  ])
  const codes = [first.status, second.status].sort()
  check(codes[0] === 200 && codes[1] === 409, `One request wins and one is refused, got ${codes.join(' and ')}`)

  const moved = await pool.query(`SELECT COUNT(*)::int AS total FROM cluster_status_history WHERE cluster_id = $1 AND new_status = 'in_progress'`, [issueId])
  check(moved.rows[0].total === 1, 'Only one In progress history row was written')

  console.log('\nResolve and reopen')

  const resolved = await call('PATCH', statusUrl, adminToken, { status: 'resolved', note: 'Repaired on Friday.' })
  check(resolved.status === 200, 'In progress to Resolved works')

  const listed = await call('GET', '/issues?status=resolved&limit=50')
  check(listed.body.issues.some((item) => item.id === issueId), 'The resolved issue is in the resolved list')

  const merge = await call('POST', '/issues/merge', moderatorToken, { sourceId: issueId, targetId: issueId })
  check(merge.status === 400, 'Merge still validates its input')

  const noReason = await call('PATCH', statusUrl, adminToken, { status: 'open' })
  check(noReason.status === 400 && noReason.body.error.field === 'note', 'Reopening without a reason is refused')

  const reopened = await call('PATCH', statusUrl, adminToken, { status: 'open', note: 'The AC broke again.' })
  check(reopened.status === 200 && reopened.body.status === 'open', 'Reopening with a reason works')

  console.log('\nOfficial responses')

  const asStudentResponse = await call('POST', `/issues/${issueId}/responses`, studentToken, { body: 'Hello' })
  const asModeratorResponse = await call('POST', `/issues/${issueId}/responses`, moderatorToken, { body: 'Hello' })
  check(asStudentResponse.status === 403 && asModeratorResponse.status === 403, 'Only an admin can post a response')

  const empty = await call('POST', `/issues/${issueId}/responses`, adminToken, { body: '   ' })
  check(empty.status === 400, 'An empty response is refused')

  const posted = await call('POST', `/issues/${issueId}/responses`, adminToken, {
    body: '<b>The repair</b> is booked for Friday.'
  })
  check(posted.status === 201, `An admin posts a response, status ${posted.status}`)
  check(posted.status === 201 && !posted.body.response.body.includes('<'), 'HTML is stripped from the response')

  console.log('\nWhat the issue shows now')

  const detail = await call('GET', `/issues/${issueId}`)
  const history = detail.body.history

  check(history.length === 5, `The history has 5 rows (created, acknowledged, in progress, resolved, reopened), got ${history.length}`)
  check(
    history.map((row) => row.newStatus).join() === 'open,acknowledged,in_progress,resolved,open',
    'The history is in order'
  )
  check(history[0].byStaff === false && history.slice(1).every((row) => row.byStaff === true), 'Only the first row has no staff member')
  check(detail.body.responses.length === 1, 'The response shows on the issue')
  check(detail.body.issue.status === 'open', 'The issue is open again')
  check(detail.body.issue.nextStatuses.join() === 'acknowledged', 'nextStatuses matches the workflow')
  check(!/author|hash|admin_id|@/i.test(JSON.stringify(detail.body)), 'Nobody is named in the answer (no author, hash or email)')

  console.log('\nAudit log')

  const audit = await pool.query(
    'SELECT action, actor_id, details FROM audit_logs WHERE entity_id = $1 ORDER BY created_at ASC',
    [issueId]
  )
  const statusRows = audit.rows.filter((row) => row.action === 'change_issue_status')
  const responseRows = audit.rows.filter((row) => row.action === 'post_response')

  check(statusRows.length === 4, `4 status changes are in the audit log, got ${statusRows.length}`)
  check(responseRows.length === 1, 'The response is in the audit log')
  check(audit.rows.every((row) => row.actor_id), 'Every audit row names the staff member')
  check(!/author|hash/i.test(JSON.stringify(audit.rows.map((row) => row.details))), 'No audit row holds an author')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. Status changes and responses work.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Status check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })