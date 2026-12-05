import bcrypt from 'bcryptjs'
import pool from './pool.js'
import config from '../config/env.js'
import { checkPassword } from '../utils/password.js'
import { findOrCreateGoogleUser } from '../utils/googleAccount.js'

// Check for the password rules, the log-in-after-registering flow and the Google account rules.
//
//   node src/db/authFlowCheck.js
//
// The server must be running (npm run dev) and the database must have the google_sub column
// (npm run db:reset, or node src/db/addGoogleColumn.js). Run it from the server folder.
// It creates a few throwaway accounts (emails that start with pwcheck or googlecheck) and removes them at the end.
// No real Google token is needed: the account rules are tested directly, the token check is tested with a bad token.

const BASE = `http://localhost:${config.port}/api`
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

async function call(method, path, body) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    })
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  return { status: response.status, body: await response.json().catch(() => null) }
}

async function removeDemo() {
  await pool.query(`DELETE FROM users WHERE email LIKE 'pwcheck%' OR email LIKE 'googlecheck%'`)
}

async function run() {
  await removeDemo()

  // ------------------------------------------------------------
  console.log('\nPassword rules')

  const EMAIL = 'pwcheck.ali@gmail.com'
  const verdict = (password, email = EMAIL) => checkPassword(password, email)
  const failed = (result) => result.rules.filter((rule) => !rule.passed).map((rule) => rule.id)

  check(failed(verdict('abc')).includes('length'), 'A 3 character password fails the length rule')
  check(failed(verdict('alllowercase1!')).join() === 'case', 'No uppercase letter: only the case rule fails')
  check(failed(verdict('ALLUPPERCASE1!')).join() === 'case', 'No lowercase letter: only the case rule fails')
  check(failed(verdict('NoNumbersHere!')).join() === 'number', 'No digit: only the number rule fails')
  check(failed(verdict('NoSymbols12345')).join() === 'symbol', 'No symbol: only the symbol rule fails')
  check(failed(verdict('Password123!')).includes('common'), 'Password123! is caught as a common password')
  check(failed(verdict('P@ssw0rd!')).includes('common'), 'P@ssw0rd! is caught (letters swapped for symbols)')
  check(failed(verdict('Qwerty#2024')).includes('common'), 'Qwerty#2024 is caught as a common password')
  check(failed(verdict('Pwcheck#2026x')).join() === 'personal', 'A password with the email name fails only the personal rule')
  check(failed(verdict('Sana#Reads42', 'sana.khan@students.au.edu.pk')).join() === 'personal', 'A piece of the email name (sana) is caught')
  check(!verdict('x'.repeat(40) + 'Aa1!x'.repeat(8)).ok, 'More than 72 bytes is refused (bcrypt would cut it)')
  check(verdict('Demo@1234').ok, 'Demo@1234 meets every rule')
  check(verdict('Rivers&Mountains42').ok && verdict('Rivers&Mountains42').level === 'strong', 'A long mixed password is strong')
  check(verdict('Rivers&4a').ok && verdict('Rivers&4a').level === 'good', 'A short password that meets every rule is good, not strong')
  check(verdict('abc').level === 'weak' && verdict('Abcdefg1').level === 'fair', 'Levels: weak and fair for passwords that fail a rule')

  // ------------------------------------------------------------
  console.log('\nRegistering with a password')

  for (const [password, rule] of [
    ['Sh0rt!', null],
    ['alllowercase1!', 'uppercase'],
    ['NoNumbersHere!', 'number'],
    ['NoSymbols12345', 'symbol'],
    ['Password123!', 'common'],
    ['Pwcheck#2026x', 'email']
  ]) {
    const result = await call('POST', '/auth/register', { email: EMAIL, password })

    if (rule === null) {
      check(result.status === 400 && result.body.error.code === 'WEAK_PASSWORD', `${password}: refused as weak`)
    } else {
      check(
        result.status === 400 &&
          result.body.error.code === 'WEAK_PASSWORD' &&
          result.body.error.problems.join(' ').toLowerCase().includes(rule),
        `${password}: refused, the answer mentions ${rule}`
      )
    }
  }

  const unknown = await pool.query('SELECT 1 FROM users WHERE email = $1', [EMAIL])
  check(unknown.rowCount === 0, 'A refused password creates no account')

  const STRONG = 'Rivers&Mountains42'
  const registered = await call('POST', '/auth/register', { email: EMAIL, password: STRONG })
  check(registered.status === 201, `A strong password registers, status ${registered.status}`)

  const early = await call('POST', '/auth/login', { email: EMAIL, password: STRONG })
  check(early.status === 403 && early.body.error.code === 'NOT_VERIFIED', 'Logging in before verifying the email is refused')

  // Use a code we know, instead of reading the email
  const account = (await pool.query('SELECT id FROM users WHERE email = $1', [EMAIL])).rows[0]
  await pool.query(`UPDATE otp_codes SET code_hash = $2 WHERE user_id = $1 AND used_at IS NULL`, [
    account.id,
    await bcrypt.hash('123456', 8)
  ])

  const verified = await call('POST', '/auth/verify-otp', { email: EMAIL, code: '123456' })
  check(verified.status === 200, `The right code verifies the email, status ${verified.status}`)
  check(verified.body && verified.body.token === undefined && verified.body.user === undefined, 'Verifying does NOT sign the person in (no token in the answer)')
  check(verified.body && verified.body.email === EMAIL, 'The answer names the email, so the page can fill in the login form')

  const login = await call('POST', '/auth/login', { email: EMAIL, password: STRONG })
  check(login.status === 200 && Boolean(login.body.token), 'A separate login with the new password works')
  check((await call('POST', '/auth/login', { email: EMAIL, password: 'Wrong#Pass99' })).status === 401, 'A wrong password is refused')

  const me = await fetch(`${BASE}/auth/me`, { headers: { Authorization: `Bearer ${login.body.token}` } })
  check(me.status === 200, 'The login token opens the session')

  // ------------------------------------------------------------
  console.log('\nGoogle account rules')

  const asStudent = await findOrCreateGoogleUser({ sub: 'check-sub-1', email: 'GoogleCheck1@Students.AU.edu.pk' })
  check(asStudent.isNewAccount === true && asStudent.user.role === 'student' && asStudent.user.is_verified === true, 'A new university Google account becomes a verified student')
  check(asStudent.user.email === 'googlecheck1@students.au.edu.pk', 'The email is saved in lowercase')

  const again = await findOrCreateGoogleUser({ sub: 'check-sub-1', email: 'googlecheck1@students.au.edu.pk' })
  check(again.isNewAccount === false && again.user.id === asStudent.user.id, 'The same Google account signs into the same account')

  const asGuest = await findOrCreateGoogleUser({ sub: 'check-sub-2', email: 'googlecheck2@gmail.com' })
  check(asGuest.isNewAccount === true && asGuest.user.role === 'guest' && asGuest.user.is_verified === true, 'A new Gmail account becomes a verified guest')

  // Link: a verified password account with the same email
  const known = await bcrypt.hash('Known#Pass1', 10)
  const verifiedRow = (
    await pool.query(
      `INSERT INTO users (email, password_hash, role, is_verified) VALUES ('googlecheck3@students.au.edu.pk', $1, 'student', TRUE) RETURNING id`,
      [known]
    )
  ).rows[0]

  const linked = await findOrCreateGoogleUser({ sub: 'check-sub-3', email: 'googlecheck3@students.au.edu.pk' })
  const linkedRow = (await pool.query('SELECT password_hash, google_sub, role FROM users WHERE id = $1', [verifiedRow.id])).rows[0]
  check(linked.user.id === verifiedRow.id && linked.isNewAccount === false, 'An existing verified account is found by its email')
  check(linkedRow.google_sub === 'check-sub-3' && linkedRow.role === 'student', 'The Google id is linked and the role is kept')
  check(await bcrypt.compare('Known#Pass1', linkedRow.password_hash), 'The old password still works after linking')

  // Takeover: an unverified signup that someone made with a password
  const pending = (
    await pool.query(
      `INSERT INTO users (email, password_hash, role, is_verified) VALUES ('googlecheck4@students.au.edu.pk', $1, 'student', FALSE) RETURNING id`,
      [known]
    )
  ).rows[0]
  await pool.query(`INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at) VALUES ($1, 'x', 'register', NOW() + INTERVAL '10 minutes')`, [pending.id])

  const taken = await findOrCreateGoogleUser({ sub: 'check-sub-4', email: 'googlecheck4@students.au.edu.pk' })
  const takenRow = (await pool.query('SELECT password_hash, is_verified FROM users WHERE id = $1', [pending.id])).rows[0]
  const openCodes = await pool.query('SELECT 1 FROM otp_codes WHERE user_id = $1 AND used_at IS NULL', [pending.id])
  check(taken.user.id === pending.id && takenRow.is_verified === true, 'An unverified signup is verified by Google')
  check(!(await bcrypt.compare('Known#Pass1', takenRow.password_hash)), 'The password chosen during that unverified signup stops working')
  check(openCodes.rowCount === 0, 'Its open verification codes are cancelled')

  // A different Google account for the same email
  let mismatch = null
  try {
    await findOrCreateGoogleUser({ sub: 'check-sub-OTHER', email: 'googlecheck1@students.au.edu.pk' })
  } catch (error) {
    mismatch = error
  }
  check(Boolean(mismatch) && mismatch.code === 'GOOGLE_ACCOUNT_MISMATCH', 'A second Google account for the same email is refused')

  let invalid = null
  try {
    await findOrCreateGoogleUser({ sub: 'check-sub-5', email: 'not-an-email' })
  } catch (error) {
    invalid = error
  }
  check(Boolean(invalid) && invalid.code === 'INVALID_EMAIL', 'An unusable email is refused')

  // Two sign-ins at the very same moment still make one account
  const race = await Promise.all([
    findOrCreateGoogleUser({ sub: 'check-sub-6', email: 'googlecheck6@gmail.com' }),
    findOrCreateGoogleUser({ sub: 'check-sub-6', email: 'googlecheck6@gmail.com' })
  ])
  const raceCount = await pool.query(`SELECT COUNT(*)::int AS total FROM users WHERE email = 'googlecheck6@gmail.com'`)
  check(race[0].user.id === race[1].user.id && raceCount.rows[0].total === 1, 'Two parallel first sign-ins create exactly one account')

  const googleOnly = await call('POST', '/auth/login', { email: 'googlecheck2@gmail.com', password: 'Anything#Else1' })
  check(googleOnly.status === 401, 'A Google-only account cannot be opened with a password')

  // ------------------------------------------------------------
  console.log('\nThe Google endpoints')

  const providers = await call('GET', '/auth/providers')
  check(providers.status === 200 && 'google' in providers.body, 'GET /auth/providers answers')

  if (config.google.clientId) {
    check(providers.body.google && providers.body.google.clientId === config.google.clientId, 'The Google client id is offered to the page')

    const bad = await call('POST', '/auth/google', { credential: 'not-a-real-token' })
    check(bad.status === 401 && bad.body.error.code === 'GOOGLE_TOKEN_INVALID', 'A made-up token is refused (401)')
  } else {
    check(providers.body.google === null, 'With no GOOGLE_CLIENT_ID the Google button is switched off')

    const off = await call('POST', '/auth/google', { credential: 'anything' })
    check(off.status === 503 && off.body.error.code === 'GOOGLE_NOT_CONFIGURED', 'POST /auth/google answers 503 when it is not set up')
  }

  check((await call('POST', '/auth/google', {})).status === (config.google.clientId ? 400 : 503), 'A request without a credential is refused')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. Passwords are checked, registering needs a separate login, Google accounts follow the rules.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Auth flow check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })