import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import pool from '../db/pool.js'
import { classifyEmail } from './emailRules.js'

// Finds or creates the EchoBoard account for a verified Google identity.
//
// payload: { sub, email } from a Google ID token that was already verified (signature, audience, email_verified).
// Returns { user, isNewAccount } where user has id, email, role, department_id, is_verified.
// Throws an Error with .code = 'INVALID_EMAIL' or 'GOOGLE_ACCOUNT_MISMATCH'.
//
// Rules:
//   - A Google account that has signed in before is found by its Google id.
//   - A new Google account gets a student account for a university email (.edu or .edu.xx) and a guest account
//     for any other email. Google already proved the mailbox, so there is no OTP and the account is verified.
//   - An existing verified account with the same email is linked, and keeps its role and its password.
//   - An existing UNVERIFIED account with the same email is taken over: it becomes verified and its password is
//     replaced by an unusable one, so a password someone chose while pretending to be this person stops working.
//   - Google-only accounts get a random password nobody knows. Password login cannot be used for them.

const COLUMNS = 'id, email, role, department_id, is_verified, google_sub'

async function unusablePasswordHash() {
  return bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
}

function problem(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

export async function findOrCreateGoogleUser({ sub, email: rawEmail }) {
  const { status, email } = classifyEmail(rawEmail)

  if (status === 'invalid') throw problem('INVALID_EMAIL', 'The Google account has no usable email address.')

  const found = await pool.query(
    `SELECT ${COLUMNS} FROM users WHERE google_sub = $1 OR email = $2 ORDER BY (google_sub = $1) DESC LIMIT 1`,
    [sub, email]
  )

  if (found.rowCount > 0) {
    const user = found.rows[0]

    // Signed in with Google before
    if (user.google_sub === sub) return { user, isNewAccount: false }

    // Same email, but already tied to a different Google account
    if (user.google_sub) throw problem('GOOGLE_ACCOUNT_MISMATCH', 'This email is linked to a different Google account.')

    if (user.is_verified) {
      await pool.query('UPDATE users SET google_sub = $2 WHERE id = $1 AND google_sub IS NULL', [user.id, sub])
      return { user: { ...user, google_sub: sub }, isNewAccount: false }
    }

    // Unverified signup: Google proves the mailbox, so verify it and cancel the password that was set
    const client = await pool.connect()

    try {
      await client.query('BEGIN')
      await client.query('UPDATE users SET google_sub = $2, is_verified = TRUE, password_hash = $3 WHERE id = $1', [
        user.id,
        sub,
        await unusablePasswordHash()
      ])
      await client.query('UPDATE otp_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [user.id])
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }

    return { user: { ...user, google_sub: sub, is_verified: true }, isNewAccount: false }
  }

  try {
    const inserted = await pool.query(
      `INSERT INTO users (email, password_hash, role, is_verified, google_sub)
       VALUES ($1, $2, $3, TRUE, $4)
       RETURNING ${COLUMNS}`,
      [email, await unusablePasswordHash(), status, sub]
    )

    return { user: inserted.rows[0], isNewAccount: true }
  } catch (error) {
    // Two sign-ins at the very same moment: the second one finds the account the first one made
    if (error.code === '23505') return findOrCreateGoogleUser({ sub, email })
    throw error
  }
}