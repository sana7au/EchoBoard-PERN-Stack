import bcrypt from 'bcryptjs'
import pool from './pool.js'
import config from '../config/env.js'

// H34 check: an admin can promote a user and see the audit trail. Roles, guards and the audit viewer.
//
//   node src/db/rolesCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It creates two test accounts (rolecheck-student@students.au.edu.pk and
// rolecheck-guest@gmail.com) straight in the database, calls the real API and removes everything at the end,
// including the audit rows of the test accounts.

const BASE = `http://localhost:${config.port}/api`
const STUDENT_EMAIL = 'rolecheck-student@students.au.edu.pk'
const GUEST_EMAIL = 'rolecheck-guest@gmail.com'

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
  const found = await pool.query(`SELECT id FROM users WHERE email LIKE 'rolecheck-%'`)
  const ids = found.rows.map((row) => row.id)

  if (ids.length > 0) {
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'user' AND entity_id = ANY($1::uuid[])`, [ids])
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids])
  }
}

async function run() {
  await removeDemo()

  const admin = await login('admin@au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const student = await login('student@students.au.edu.pk')

  const passwordHash = await bcrypt.hash(config.demoPassword, 10)

  const created = await pool.query(
    `INSERT INTO users (email, password_hash, role, is_verified)
     VALUES ($1, $3, 'student', TRUE), ($2, $3, 'guest', TRUE)
     RETURNING id, email`,
    [STUDENT_EMAIL, GUEST_EMAIL, passwordHash]
  )

  const testStudentId = created.rows.find((row) => row.email === STUDENT_EMAIL).id
  const testGuestId = created.rows.find((row) => row.email === GUEST_EMAIL).id

  console.log('\nWho may ask')

  for (const [method, path, body] of [
    ['GET', '/staff/users'],
    ['GET', '/staff/audit'],
    ['PATCH', `/staff/users/${testStudentId}`, { role: 'moderator' }]
  ]) {
    check((await call(method, path, null, body)).status === 401, `No login answers 401 (${method} ${path.split('?')[0].replace(testStudentId, ':id')})`)
    check((await call(method, path, student.token, body)).status === 403, 'A student gets 403')
    check((await call(method, path, moderator.token, body)).status === 403, 'A moderator gets 403 (admin only)')
  }

  console.log('\nThe user list')

  const list = await call('GET', `/staff/users?q=rolecheck-student`, admin.token)
  check(list.status === 200, 'An admin gets the list')
  check(list.body.users.length === 1 && list.body.users[0].email === STUDENT_EMAIL, 'The email search finds exactly the test student')
  check(list.body.users[0].role === 'student' && list.body.users[0].change.allowed === true, 'The student can be changed')
  check(list.body.users[0].change.roles.join() === 'moderator,admin', 'The student can become a moderator or an admin')
  check(!/password|hash/i.test(JSON.stringify(list.body)), 'The list has no password or hash field')
  check(
    ['guest', 'student', 'moderator', 'admin'].every((role) => typeof list.body.counts[role] === 'number'),
    'The counts have every role'
  )

  const guests = await call('GET', '/staff/users?role=guest&limit=50', admin.token)
  check(guests.body.users.every((user) => user.role === 'guest') && guests.body.users.some((user) => user.email === GUEST_EMAIL), 'role=guest lists only guests')

  const guestRow = (await call('GET', '/staff/users?q=rolecheck-guest', admin.token)).body.users[0]
  check(guestRow.change.allowed === false && guestRow.change.roles.length === 0, 'A guest cannot be changed')

  const own = (await call('GET', '/staff/users?q=admin@au.edu.pk', admin.token)).body.users.find((user) => user.id === admin.userId)
  check(Boolean(own) && own.isYou === true && own.change.allowed === false, 'The admin sees their own account as not changeable')

  check((await call('GET', '/staff/users?q=a', admin.token)).status === 400, 'A one-character search answers 400')
  check((await call('GET', '/staff/users?role=bogus', admin.token)).status === 400, 'An unknown role filter answers 400')
  check((await call('GET', '/staff/users?limit=0', admin.token)).status === 400, 'limit=0 answers 400')

  console.log('\nRefusals')

  const sameRole = await call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'student' })
  check(sameRole.status === 409 && sameRole.body.error.code === 'SAME_ROLE', 'The same role is refused')

  const toGuest = await call('PATCH', `/staff/users/${testGuestId}`, admin.token, { role: 'moderator' })
  check(toGuest.status === 409 && toGuest.body.error.code === 'NOT_UNIVERSITY_EMAIL', 'A guest cannot be promoted')

  const ownChange = await call('PATCH', `/staff/users/${admin.userId}`, admin.token, { role: 'student' })
  check(ownChange.status === 403 && ownChange.body.error.code === 'OWN_ROLE', 'An admin cannot change their own role')

  check((await call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'guest' })).status === 400, 'guest is not a role that can be given')
  check((await call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'bogus' })).status === 400, 'An unknown role answers 400')
  check((await call('PATCH', '/staff/users/00000000-0000-4000-8000-000000000000', admin.token, { role: 'moderator' })).status === 404, 'An unknown account answers 404')
  check((await call('PATCH', '/staff/users/not-an-id', admin.token, { role: 'moderator' })).status === 404, 'A bad id answers 404')

  console.log('\nPromote, and the new role works at once')

  const promoted = await call('PATCH', `/staff/users/${testStudentId}`, admin.token, {
    role: 'moderator',
    note: '<b>Trusted</b> helper'
  })
  check(promoted.status === 200 && promoted.body.user.role === 'moderator', `The student becomes a moderator, status ${promoted.status}`)
  check(promoted.body.previousRole === 'student', 'The answer says the previous role')

  const nowModerator = (await call('GET', '/staff/users?q=rolecheck-student', admin.token)).body.users[0]
  check(nowModerator.role === 'moderator', 'The list shows the new role')

  const tester = await login(STUDENT_EMAIL)
  check((await call('GET', '/staff/queue?tab=held', tester.token)).status === 200, 'The new moderator can open the moderation queue')
  check((await call('GET', '/staff/analytics/summary', tester.token)).status === 403, 'A moderator still cannot open analytics')

  const toAdmin = await call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'admin' })
  check(toAdmin.status === 200, 'The moderator becomes an admin')
  check((await call('GET', '/staff/analytics/summary', tester.token)).status === 200, 'The same token now opens analytics')

  const demoted = await call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'student' })
  check(demoted.status === 200, 'The admin is demoted to student')
  check((await call('GET', '/staff/queue?tab=held', tester.token)).status === 403, 'The old token loses staff access at once')

  console.log('\nTwo admins at the same moment')

  const [first, second] = await Promise.all([
    call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'moderator' }),
    call('PATCH', `/staff/users/${testStudentId}`, admin.token, { role: 'moderator' })
  ])
  const codes = [first.status, second.status].sort()
  check(codes[0] === 200 && codes[1] === 409, `One request wins and one is refused, got ${codes.join(' and ')}`)

  console.log('\nThe audit trail')

  const trail = await call('GET', `/staff/audit?entity=user&q=${STUDENT_EMAIL}&limit=50`, admin.token)
  check(trail.status === 200, 'An admin gets the audit log')
  check(trail.body.total === 4, `4 role changes are on record (refused attempts write nothing), got ${trail.body.total}`)

  const rows = trail.body.entries
  check(rows.every((row) => row.action === 'change_user_role' && row.entityType === 'user' && row.entityId === testStudentId), 'Every row is a role change of the test account')
  check(rows.every((row) => row.actorEmail === 'admin@au.edu.pk'), 'Every row names the admin who acted')

  const dates = rows.map((row) => Date.parse(row.createdAt))
  check(dates.every((time, index) => index === 0 || time <= dates[index - 1]), 'The newest entry is first')

  const oldest = rows[rows.length - 1].details
  check(oldest.from === 'student' && oldest.to === 'moderator' && oldest.email === STUDENT_EMAIL, 'The first entry says student to moderator')
  check(oldest.note === 'Trusted helper', 'HTML is stripped from the note')

  check(rows.every((row) => !Object.keys(row.details).some((key) => /hash|author/i.test(key))), 'No audit row has an author or hash key')

  check(trail.body.actions.includes('change_user_role'), 'The action list includes change_user_role')

  const everything = await call('GET', '/staff/audit?limit=50', admin.token)
  check(everything.status === 200 && everything.body.total >= 4, 'The unfiltered log answers')

  const byAction = await call('GET', '/staff/audit?action=change_user_role&limit=50', admin.token)
  check(byAction.body.entries.every((row) => row.action === 'change_user_role'), 'The action filter keeps only that action')

  const byEntity = await call('GET', '/staff/audit?entity=issue&limit=50', admin.token)
  check(byEntity.body.entries.every((row) => row.entityType === 'issue'), 'The entity filter keeps only that entity')

  const page = await call('GET', `/staff/audit?entity=user&q=${STUDENT_EMAIL}&limit=1`, admin.token)
  check(page.body.entries.length === 1 && page.body.hasMore === true, 'limit=1 gives one entry and says there are more')

  const future = await call('GET', '/staff/audit?from=2999-12-31', admin.token)
  check(future.body.total === 0, 'A start date far in the future gives nothing')

  const today = new Date().toISOString().slice(0, 10)
  const todayOnly = await call('GET', `/staff/audit?entity=user&q=${STUDENT_EMAIL}&from=${today}&to=${today}`, admin.token)
  check(todayOnly.body.total <= 4, 'A date range is accepted')

  for (const [name, path] of [
    ['an unknown entity', 'entity=bogus'],
    ['an action with bad characters', 'action=Bad-Action!'],
    ['a date that does not exist', 'from=2026-13-40'],
    ['from later than to', 'from=2026-05-02&to=2026-05-01'],
    ['limit=51', 'limit=51'],
    ['a one-character search', 'q=a']
  ]) {
    check((await call('GET', `/staff/audit?${path}`, admin.token)).status === 400, `${name} answers 400`)
  }

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. An admin can promote a user and see the audit trail.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Roles check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })