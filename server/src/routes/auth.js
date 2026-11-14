import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'
import { z } from 'zod'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { classifyEmail } from '../utils/emailRules.js'
import { sendOtpEmail } from '../utils/mailer.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

// Used so a login for an unknown email takes about as long as a real one
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10)

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
function fail(res, status, code, message, extra = {}) {
  return res.status(status).json({ error: { code, message, ...extra } })
}

function validationMessage(issue) {
  const field = issue && issue.path ? issue.path[0] : ''
  if (field === 'password') return 'Password must be 8 to 72 characters.'
  if (field === 'code') return 'Enter the 6-digit code.'
  if (field === 'email') return 'Enter a valid email address.'
  return 'Invalid request.'
}

function parseBody(schema, body, res) {
  const result = schema.safeParse(body || {})
  if (!result.success) {
    fail(res, 400, 'VALIDATION_ERROR', validationMessage(result.error.issues[0]))
    return null
  }
  return result.data
}

function formatUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    departmentId: user.department_id,
    isVerified: user.is_verified
  }
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.expiresIn
  })
}

function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0')
}

// Creates a new OTP row (hashed) and retires any older unused codes for the same purpose
async function issueOtp(db, userId, purpose) {
  const code = generateOtp()
  const codeHash = await bcrypt.hash(code, 8)

  await db.query(
    `UPDATE otp_codes
     SET used_at = NOW()
     WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
    [userId, purpose]
  )

  await db.query(
    `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4::int * INTERVAL '1 minute'))`,
    [userId, codeHash, purpose, config.otp.expiryMinutes]
  )

  return code
}

// Seconds the person still has to wait before another code may be sent (0 means allowed)
async function getCooldownSeconds(userId, purpose) {
  const result = await pool.query(
    `SELECT GREATEST(0, CEIL($3::int - EXTRACT(EPOCH FROM (NOW() - created_at))))::int AS wait
     FROM otp_codes
     WHERE user_id = $1 AND purpose = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, purpose, config.otp.resendSeconds]
  )

  return result.rowCount === 0 ? 0 : result.rows[0].wait
}

// ---------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------
const registerSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(8).max(72)
})

const loginSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(72)
})

const emailOnlySchema = z.object({
  email: z.string().min(1).max(254)
})

const verifySchema = z.object({
  email: z.string().min(1).max(254),
  code: z.string().trim().regex(/^\d{6}$/)
})

// ---------------------------------------------------------------
// POST /api/auth/check-email  (powers the live hint in the gate modal)
// ---------------------------------------------------------------
router.post('/check-email', (req, res) => {
  const raw = req.body && typeof req.body.email === 'string' ? req.body.email : ''
  const { status, email } = classifyEmail(raw)

  const messages = {
    student: 'University email detected. You will get a student account.',
    guest: 'Non-university email. You will get a guest account (view only).',
    invalid: 'Enter a valid email address.'
  }

  return res.json({ status, email, message: messages[status] })
})

// ---------------------------------------------------------------
// POST /api/auth/register
// ---------------------------------------------------------------
router.post('/register', async (req, res) => {
  const data = parseBody(registerSchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  try {
    const passwordHash = await bcrypt.hash(data.password, 10)
    const existing = await pool.query('SELECT id, is_verified FROM users WHERE email = $1', [email])

    let userId

    if (existing.rowCount > 0) {
      const user = existing.rows[0]

      if (user.is_verified) {
        return fail(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists. Please log in.')
      }

      // Unverified account trying again: allowed, but the resend cooldown still applies
      const wait = await getCooldownSeconds(user.id, 'register')
      if (wait > 0) {
        return fail(res, 429, 'OTP_COOLDOWN', `Please wait ${wait} seconds before requesting a new code.`, {
          retryAfterSeconds: wait
        })
      }

      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, user.id])
      userId = user.id
    } else {
      const inserted = await pool.query(
        `INSERT INTO users (email, password_hash, role, is_verified)
         VALUES ($1, $2, $3, FALSE)
         RETURNING id`,
        [email, passwordHash, status]
      )
      userId = inserted.rows[0].id
    }

    const code = await issueOtp(pool, userId, 'register')

    try {
      await sendOtpEmail(email, code, config.otp.expiryMinutes)
    } catch (mailError) {
      console.error('OTP email failed:', mailError.message)
      return fail(res, 502, 'MAIL_FAILED', 'We could not send the code. Please try Resend in a minute.')
    }

    return res.status(201).json({
      message: 'Account created. Enter the 6-digit code we sent you.',
      email,
      role: status,
      expiresInMinutes: config.otp.expiryMinutes,
      resendAfterSeconds: config.otp.resendSeconds
    })
  } catch (error) {
    // Two parallel registrations for the same email: the unique constraint stops the second
    if (error.code === '23505') {
      return fail(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists. Please log in.')
    }
    console.error('Register failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// POST /api/auth/verify-otp
// ---------------------------------------------------------------
router.post('/verify-otp', async (req, res) => {
  const data = parseBody(verifySchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  try {
    const userResult = await pool.query(
      `SELECT id, email, role, department_id, is_verified
       FROM users
       WHERE email = $1`,
      [email]
    )

    if (userResult.rowCount === 0) {
      return fail(res, 400, 'INVALID_CODE', 'That code is not correct.')
    }

    const user = userResult.rows[0]

    if (user.is_verified) {
      return fail(res, 409, 'ALREADY_VERIFIED', 'This email is already verified. Please log in.')
    }

    const otpResult = await pool.query(
      `SELECT id, code_hash, attempts, (expires_at <= NOW()) AS expired
       FROM otp_codes
       WHERE user_id = $1 AND purpose = 'register' AND used_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [user.id]
    )

    if (otpResult.rowCount === 0) {
      return fail(res, 400, 'NO_ACTIVE_CODE', 'No active code. Please request a new one.')
    }

    const otp = otpResult.rows[0]

    if (otp.expired) {
      return fail(res, 400, 'CODE_EXPIRED', 'This code has expired. Please request a new one.')
    }

    if (otp.attempts >= config.otp.maxAttempts) {
      return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.')
    }

    // Count the attempt first, atomically, so parallel guesses cannot beat the limit
    const bump = await pool.query(
      `UPDATE otp_codes
       SET attempts = attempts + 1
       WHERE id = $1 AND used_at IS NULL AND attempts < $2 AND expires_at > NOW()
       RETURNING attempts`,
      [otp.id, config.otp.maxAttempts]
    )

    if (bump.rowCount === 0) {
      return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.')
    }

    const attemptsUsed = bump.rows[0].attempts
    const matches = await bcrypt.compare(data.code, otp.code_hash)

    if (!matches) {
      const attemptsLeft = config.otp.maxAttempts - attemptsUsed

      if (attemptsLeft <= 0) {
        return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.')
      }

      return fail(
        res,
        400,
        'INVALID_CODE',
        `That code is not correct. ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.`,
        { attemptsLeft }
      )
    }

    // Correct code: mark it used and verify the account in one transaction
    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      const used = await client.query(
        'UPDATE otp_codes SET used_at = NOW() WHERE id = $1 AND used_at IS NULL RETURNING id',
        [otp.id]
      )

      if (used.rowCount === 0) {
        await client.query('ROLLBACK')
        return fail(res, 400, 'NO_ACTIVE_CODE', 'No active code. Please request a new one.')
      }

      await client.query('UPDATE users SET is_verified = TRUE WHERE id = $1', [user.id])
      await client.query('COMMIT')
    } catch (transactionError) {
      await client.query('ROLLBACK')
      throw transactionError
    } finally {
      client.release()
    }

    const verifiedUser = { ...user, is_verified: true }

    return res.json({
      message: 'Email verified. You are now signed in.',
      token: signToken(verifiedUser),
      user: formatUser(verifiedUser)
    })
  } catch (error) {
    console.error('Verify OTP failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// POST /api/auth/resend-otp
// ---------------------------------------------------------------
router.post('/resend-otp', async (req, res) => {
  const data = parseBody(emailOnlySchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  // Same answer for unknown, already verified and real pending emails, so nothing leaks
  const genericMessage = 'If this email has a pending signup, a new code has been sent.'

  try {
    const userResult = await pool.query('SELECT id, is_verified FROM users WHERE email = $1', [email])

    if (userResult.rowCount === 0 || userResult.rows[0].is_verified) {
      return res.json({ message: genericMessage, resendAfterSeconds: config.otp.resendSeconds })
    }

    const user = userResult.rows[0]
    const wait = await getCooldownSeconds(user.id, 'register')

    if (wait > 0) {
      return fail(res, 429, 'OTP_COOLDOWN', `Please wait ${wait} seconds before requesting a new code.`, {
        retryAfterSeconds: wait
      })
    }

    const code = await issueOtp(pool, user.id, 'register')

    try {
      await sendOtpEmail(email, code, config.otp.expiryMinutes)
    } catch (mailError) {
      console.error('OTP email failed:', mailError.message)
      return fail(res, 502, 'MAIL_FAILED', 'We could not send the code. Please try again in a minute.')
    }

    return res.json({ message: genericMessage, resendAfterSeconds: config.otp.resendSeconds })
  } catch (error) {
    console.error('Resend OTP failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------
router.post('/login', async (req, res) => {
  const data = parseBody(loginSchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  try {
    const result = await pool.query(
      `SELECT id, email, password_hash, role, department_id, is_verified
       FROM users
       WHERE email = $1`,
      [email]
    )

    const user = result.rows[0]
    const passwordOk = await bcrypt.compare(data.password, user ? user.password_hash : DUMMY_HASH)

    if (!user || !passwordOk) {
      return fail(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.')
    }

    if (!user.is_verified) {
      return fail(res, 403, 'NOT_VERIFIED', 'Please verify your email first.', { email })
    }

    return res.json({
      token: signToken(user),
      user: formatUser(user)
    })
  } catch (error) {
    console.error('Login failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------
router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: formatUser(req.user) })
})

export default router