import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import pool from './pool.js'
import config from '../config/env.js'

// Check for the password reset flow.
//
//   node src/db/passwordResetCheck.js
//
// The server must be running (npm run dev) and the database must be up to date
// (npm run db:reset, or node src/db/addPasswordResetSupport.js). Run it from the server folder.
// It creates throwaway accounts (emails that start with resetcheck) and removes them at the end.
// The codes are replaced by a known one straight in the database, so no email has to be read.

const BASE = `http://localhost:${config.port}/api`
const OLD = 'Old#Pass1234x'
const NEW = 'Rivers&Mountains42'
const CODE = '123456'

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

async function call(method, path, body, token) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    })
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  return { status: response.status, body: await response.json().catch(() => null) }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function removeDemo() {
  await pool.query(`DELETE FROM users WHERE email LIKE 'resetcheck%'`)
}

async function addUser(email, { verified = true, google = false } = {}) {
  const hash = google ? await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10) : await bcrypt.hash(OLD, 10)

  return (
    await pool.query(
      `INSERT INTO users (email, password_hash, role, is_verified, google_sub)
       VALUES ($1, $2, 'student', $3, $4)
       RETURNING id`,
      [email, hash, verified, google ? `resetcheck-sub-${email}` : null]
    )
  ).rows[0].id
}

const resetCodes = async (userId) =>
  (await pool.query(`SELECT * FROM otp_codes WHERE user_id = $1 AND purpose = 'reset' ORDER BY created_at ASC`, [userId])).rows

// Makes the newest open reset code of a user the known code
async function useKnownCode(userId) {
  await pool.query(
    `UPDATE otp_codes SET code_hash = $2
     WHERE id = (SELECT id FROM otp_codes WHERE user_id = $1 AND purpose = 'reset' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1)`,
    [userId, await bcrypt.hash(CODE, 8)]
  )
}

// Moves the codes of a user back in time, so the 60 second wait is over
const skipWait = (userId) =>
  pool.query(`UPDATE otp_codes SET created_at = created_at - INTERVAL '2 minutes' WHERE user_id = $1 AND purpose = 'reset'`, [userId])

async function run() {
  await removeDemo()

  const EMAIL = 'resetcheck.maya@students.au.edu.pk'
  const userId = await addUser(EMAIL)
  await addUser('resetcheck.pending@gmail.com', { verified: false })

  // ------------------------------------------------------------
  console.log('\nAsking for a code')

  const known = await call('POST', '/auth/forgot-password', { email: EMAIL })
  const unknown = await call('POST', '/auth/forgot-password', { email: 'resetcheck.nobody@gmail.com' })
  const pending = await call('POST', '/auth/forgot-password', { email: 'resetcheck.pending@gmail.com' })

  check(known.status === 200 && unknown.status === 200 && pending.status === 200, 'Known, unknown and unverified emails all answer 200')
  check(
    JSON.stringify(known.body) === JSON.stringify(unknown.body) && JSON.stringify(known.body) === JSON.stringify(pending.body),
    'The three answers are identical, so the route cannot be used to find out who has an account'
  )
  check(known.body.resendAfterSeconds === 60 && known.body.expiresInMinutes === 10, 'The answer carries the 60 second wait and the 10 minute expiry')

  const codes = await resetCodes(userId)
  const strangers = await pool.query(`SELECT COUNT(*)::int AS total FROM otp_codes WHERE purpose = 'reset' AND user_id <> $1`, [userId])
  check(codes.length === 1 && codes[0].purpose === 'reset', 'The verified account got exactly one reset code')
  check(strangers.rows[0].total === 0, 'The unknown and the unverified email got nothing')

  const again = await call('POST', '/auth/forgot-password', { email: EMAIL })
  check(again.status === 200 && (await resetCodes(userId)).length === 1, 'Asking again at once gives the same answer and no second code (60 second wait)')

  check((await call('POST', '/auth/forgot-password', { email: 'not-an-email' })).status === 400, 'An invalid email answers 400')
  check((await call('POST', '/auth/forgot-password', {})).status === 400, 'A request with no email answers 400')

  const upper = await call('POST', '/auth/forgot-password', { email: 'ResetCheck.Maya@Students.AU.edu.pk' })
  check(upper.status === 200, 'The email is read in lowercase')

  // ------------------------------------------------------------
  console.log('\nCodes per hour')

  const capId = await addUser('resetcheck.cap@gmail.com')

  for (let round = 0; round < 7; round += 1) {
    await skipWait(capId)
    await call('POST', '/auth/forgot-password', { email: 'resetcheck.cap@gmail.com' })
  }

  check((await resetCodes(capId)).length === 5, 'After 5 codes in one hour no more codes are made (7 requests, 5 codes)')

  // ------------------------------------------------------------
  console.log('\nResetting the password')

  await useKnownCode(userId)

  const loginOld = await call('POST', '/auth/login', { email: EMAIL, password: OLD })
  check(loginOld.status === 200, 'Before the reset the old password works')
  const oldToken = loginOld.body.token
  check((await call('GET', '/auth/me', null, oldToken)).status === 200, 'The old login is valid')

  const weak = await call('POST', '/auth/reset-password', { email: EMAIL, code: CODE, password: 'weak' })
  check(weak.status === 400 && weak.body.error.code === 'WEAK_PASSWORD', 'A weak new password is refused')
  check((await resetCodes(userId)).every((row) => row.attempts === 0 && row.used_at === null), 'A weak password does not use up an attempt or the code')

  const personal = await call('POST', '/auth/reset-password', { email: EMAIL, code: CODE, password: 'Maya#Reads2026' })
  check(personal.status === 400 && personal.body.error.code === 'WEAK_PASSWORD', 'A new password with the email name in it is refused')

  const wrong = await call('POST', '/auth/reset-password', { email: EMAIL, code: '000000', password: NEW })
  const wrongForStranger = await call('POST', '/auth/reset-password', { email: 'resetcheck.nobody@gmail.com', code: '000000', password: NEW })
  check(wrong.status === 400 && wrong.body.error.code === 'INVALID_CODE', 'A wrong code is refused')
  check(JSON.stringify(wrong.body) === JSON.stringify(wrongForStranger.body), 'The answer for a wrong code is the same as for an email without an account')
  check((await resetCodes(userId)).some((row) => row.attempts === 1), 'A wrong code counts as one attempt')

  const unverified = await call('POST', '/auth/reset-password', { email: 'resetcheck.pending@gmail.com', code: CODE, password: NEW })
  check(unverified.status === 400 && unverified.body.error.code === 'INVALID_CODE', 'An unverified account cannot be reset')

  const same = await call('POST', '/auth/reset-password', { email: EMAIL, code: CODE, password: OLD })
  check(same.status === 400 && same.body.error.code === 'SAME_PASSWORD', 'The current password is refused as the new one')
  check((await resetCodes(userId)).every((row) => row.used_at === null), 'That refusal does not use up the code')

  await sleep(1100) // so the old login is clearly older than the change

  const done = await call('POST', '/auth/reset-password', { email: EMAIL, code: CODE, password: NEW })
  check(done.status === 200, `The right code and a good password reset it, status ${done.status}`)
  check(done.body && done.body.token === undefined && done.body.user === undefined, 'The reset does NOT sign the person in (no token in the answer)')

  const row = (await pool.query('SELECT password_changed_at FROM users WHERE id = $1', [userId])).rows[0]
  check(Boolean(row.password_changed_at), 'The time of the change is saved')
  check((await resetCodes(userId)).every((code) => code.used_at !== null), 'Every code of the account is closed after the reset')

  check((await call('POST', '/auth/login', { email: EMAIL, password: OLD })).status === 401, 'The old password no longer works')

  const loginNew = await call('POST', '/auth/login', { email: EMAIL, password: NEW })
  check(loginNew.status === 200 && Boolean(loginNew.body.token), 'The new password works')
  check((await call('GET', '/auth/me', null, loginNew.body.token)).status === 200, 'A login made right after the reset is valid')

  const stale = await call('GET', '/auth/me', null, oldToken)
  check(stale.status === 401 && stale.body.error.code === 'INVALID_TOKEN', 'The login from before the reset is no longer valid')

  const reuse = await call('POST', '/auth/reset-password', { email: EMAIL, code: CODE, password: 'Another#Strong77' })
  check(reuse.status === 400 && reuse.body.error.code === 'INVALID_CODE', 'The same code cannot be used twice')

  // ------------------------------------------------------------
  console.log('\nGuessing the code')

  const guessId = await addUser('resetcheck.guess@gmail.com')
  await call('POST', '/auth/forgot-password', { email: 'resetcheck.guess@gmail.com' })
  await useKnownCode(guessId)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await call('POST', '/auth/reset-password', { email: 'resetcheck.guess@gmail.com', code: '999999', password: NEW })
  }

  const late = await call('POST', '/auth/reset-password', { email: 'resetcheck.guess@gmail.com', code: CODE, password: NEW })
  check(late.status === 400 && late.body.error.code === 'INVALID_CODE', 'After 5 wrong guesses even the right code is refused')
  check((await call('POST', '/auth/login', { email: 'resetcheck.guess@gmail.com', password: OLD })).status === 200, 'The password stayed the same')

  // An expired code
  const expiredId = await addUser('resetcheck.expired@gmail.com')
  await call('POST', '/auth/forgot-password', { email: 'resetcheck.expired@gmail.com' })
  await useKnownCode(expiredId)
  await pool.query(`UPDATE otp_codes SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`, [expiredId])

  const expired = await call('POST', '/auth/reset-password', { email: 'resetcheck.expired@gmail.com', code: CODE, password: NEW })
  check(expired.status === 400 && expired.body.error.code === 'INVALID_CODE', 'An expired code is refused')

  // ------------------------------------------------------------
  console.log('\nAn account made with Google')

  const googleId = await addUser('resetcheck.google@gmail.com', { google: true })
  check((await call('POST', '/auth/login', { email: 'resetcheck.google@gmail.com', password: NEW })).status === 401, 'Before the reset it has no password to log in with')

  await call('POST', '/auth/forgot-password', { email: 'resetcheck.google@gmail.com' })
  await useKnownCode(googleId)

  const viaGoogle = await call('POST', '/auth/reset-password', { email: 'resetcheck.google@gmail.com', code: CODE, password: NEW })
  check(viaGoogle.status === 200, 'It can set a password through a reset')

  const afterGoogle = await call('POST', '/auth/login', { email: 'resetcheck.google@gmail.com', password: NEW })
  const link = (await pool.query('SELECT google_sub FROM users WHERE id = $1', [googleId])).rows[0]
  check(afterGoogle.status === 200 && link.google_sub === 'resetcheck-sub-resetcheck.google@gmail.com', 'It can log in with the password and the Google link is kept')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. Passwords can be reset safely and old logins end.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Password reset check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })