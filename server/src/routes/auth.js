import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'
import { z } from 'zod'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { User, OtpCode, Notification, BannedPseudonym } from '../db/models.js'
import config from '../config/env.js'
import { classifyEmail } from '../utils/emailRules.js'
import { sendOtpEmail, sendPasswordChangedEmail } from '../utils/mailer.js'
import { requireAuth } from '../middleware/auth.js'
import { activityHash, authorHash } from '../utils/hmac.js'
import { OAuth2Client } from 'google-auth-library'
import { checkPassword } from '../utils/password.js'
import { findOrCreateGoogleUser } from '../utils/googleAccount.js'

const router = Router()

// Verifies Google ID tokens (signature, expiry, issuer and that the token was made for this app)
const googleClient = config.google.clientId ? new OAuth2Client(config.google.clientId) : null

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
  if (field === 'password') return 'Enter your password.'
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

// Stops a route from inside a transaction callback. The transaction rolls back, the route sends the answer.
class RouteStop extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

// Creates a new OTP row (hashed) and retires any older unused codes for the same purpose
async function issueOtp(userId, purpose) {
  const code = generateOtp()
  const codeHash = await bcrypt.hash(code, 8)

  await sequelize.transaction(async (transaction) => {
    await OtpCode.update(
      { used_at: new Date() },
      { where: { user_id: userId, purpose, used_at: null }, transaction }
    )

    await OtpCode.create(
      {
        user_id: userId,
        code_hash: codeHash,
        purpose,
        expires_at: new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000)
      },
      { transaction }
    )
  })

  return code
}

// Seconds the person still has to wait before another code may be sent (0 means allowed)
async function getCooldownSeconds(userId, purpose) {
  const last = await OtpCode.findOne({
    where: { user_id: userId, purpose },
    attributes: ['created_at'],
    order: [['created_at', 'DESC']],
    raw: true
  })

  if (!last) return 0

  const elapsedSeconds = (Date.now() - new Date(last.created_at).getTime()) / 1000
  return Math.max(0, Math.ceil(config.otp.resendSeconds - elapsedSeconds))
}

// Counts one guess against a code, atomically: the row is locked, so parallel guesses cannot beat the limit.
// Returns the number of attempts used, or null when the code can no longer be tried (used, expired, too many).
async function countAttempt(otpId) {
  return sequelize.transaction(async (transaction) => {
    const row = await OtpCode.findByPk(otpId, { transaction, lock: transaction.LOCK.UPDATE })

    if (!row || row.used_at || row.attempts >= config.otp.maxAttempts || new Date(row.expires_at) <= new Date()) {
      return null
    }

    row.attempts += 1
    await row.save({ transaction })
    return row.attempts
  })
}

// ---------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------
const registerSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(128)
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

const resetSchema = z.object({
  email: z.string().min(1).max(254),
  code: z.string().trim().regex(/^\d{6}$/),
  password: z.string().min(1).max(128)
})

// Password reset: at most this many reset codes per account per hour (each code allows 5 guesses)
const MAX_RESET_CODES_PER_HOUR = 5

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

  // Password strength: 8 to 72 characters, upper and lower case, a number, a symbol,
  // not a common password and not the name part of the email
  const strength = checkPassword(data.password, email)

  if (!strength.ok) {
    return fail(res, 400, 'WEAK_PASSWORD', `Password is too weak. ${strength.problems[0]}`, {
      field: 'password',
      problems: strength.problems
    })
  }

  try {
    const passwordHash = await bcrypt.hash(data.password, 10)
    const existing = await User.findOne({ where: { email }, attributes: ['id', 'is_verified'], raw: true })

    let userId

    if (existing) {
      if (existing.is_verified) {
        return fail(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists. Please log in.')
      }

      // Unverified account trying again: allowed, but the resend cooldown still applies
      const wait = await getCooldownSeconds(existing.id, 'register')
      if (wait > 0) {
        return fail(res, 429, 'OTP_COOLDOWN', `Please wait ${wait} seconds before requesting a new code.`, {
          retryAfterSeconds: wait
        })
      }

      await User.update({ password_hash: passwordHash }, { where: { id: existing.id } })
      userId = existing.id
    } else {
      const created = await User.create({ email, password_hash: passwordHash, role: status, is_verified: false })
      userId = created.id
    }

    const code = await issueOtp(userId, 'register')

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
    if (error.name === 'SequelizeUniqueConstraintError') {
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
    const user = await User.findOne({
      where: { email },
      attributes: ['id', 'email', 'role', 'department_id', 'is_verified'],
      raw: true
    })

    if (!user) {
      return fail(res, 400, 'INVALID_CODE', 'That code is not correct.')
    }

    if (user.is_verified) {
      return fail(res, 409, 'ALREADY_VERIFIED', 'This email is already verified. Please log in.')
    }

    const otp = await OtpCode.findOne({
      where: { user_id: user.id, purpose: 'register', used_at: null },
      attributes: ['id', 'code_hash', 'attempts', 'expires_at'],
      order: [['created_at', 'DESC']],
      raw: true
    })

    if (!otp) {
      return fail(res, 400, 'NO_ACTIVE_CODE', 'No active code. Please request a new one.')
    }

    if (new Date(otp.expires_at) <= new Date()) {
      return fail(res, 400, 'CODE_EXPIRED', 'This code has expired. Please request a new one.')
    }

    if (otp.attempts >= config.otp.maxAttempts) {
      return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.')
    }

    // Count the attempt first, atomically, so parallel guesses cannot beat the limit
    const attemptsUsed = await countAttempt(otp.id)

    if (attemptsUsed === null) {
      return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.')
    }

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
    await sequelize.transaction(async (transaction) => {
      const row = await OtpCode.findByPk(otp.id, { transaction, lock: transaction.LOCK.UPDATE })

      if (!row || row.used_at) {
        throw new RouteStop(400, 'NO_ACTIVE_CODE', 'No active code. Please request a new one.')
      }

      await row.update({ used_at: new Date() }, { transaction })
      await User.update({ is_verified: true }, { where: { id: user.id }, transaction })
    })

    // Registering by email does not sign the person in: they log in with their new password next.
    // (Sign in with Google is different: Google proves the mailbox and the person is signed in at once.)
    return res.json({
      message: 'Email verified. Please log in to continue.',
      email: user.email,
      role: user.role
    })
  } catch (error) {
    if (error instanceof RouteStop) return fail(res, error.status, error.code, error.message, error.extra)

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
    const user = await User.findOne({ where: { email }, attributes: ['id', 'is_verified'], raw: true })

    if (!user || user.is_verified) {
      return res.json({ message: genericMessage, resendAfterSeconds: config.otp.resendSeconds })
    }

    const wait = await getCooldownSeconds(user.id, 'register')

    if (wait > 0) {
      return fail(res, 429, 'OTP_COOLDOWN', `Please wait ${wait} seconds before requesting a new code.`, {
        retryAfterSeconds: wait
      })
    }

    const code = await issueOtp(user.id, 'register')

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
    const user = await User.findOne({
      where: { email },
      attributes: ['id', 'email', 'password_hash', 'role', 'department_id', 'is_verified'],
      raw: true
    })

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
// POST /api/auth/forgot-password   body: { email }
// Sends a 6-digit reset code to a verified account. The answer is always the same, whether the email has an
// account or not, so nobody can use this route to find out who is registered.
// A verified account always qualifies: an account made with Google can use a reset to add a password too.
// ---------------------------------------------------------------
router.post('/forgot-password', async (req, res) => {
  const data = parseBody(emailOnlySchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  const reply = {
    message: 'If this email has an account, we sent a 6-digit code to it.',
    expiresInMinutes: config.otp.expiryMinutes,
    resendAfterSeconds: config.otp.resendSeconds
  }

  try {
    const user = await User.findOne({ where: { email }, attributes: ['id', 'is_verified'], raw: true })

    // No account, or an account that never verified its email: same answer, nothing is sent
    if (!user || !user.is_verified) {
      await bcrypt.hash('000000', 8)
      return res.json(reply)
    }

    // Too soon after the last code, or too many codes this hour: same answer, nothing is sent
    const wait = await getCooldownSeconds(user.id, 'reset')

    if (wait > 0) return res.json(reply)

    const recent = await OtpCode.count({
      where: { user_id: user.id, purpose: 'reset', created_at: { [Op.gt]: new Date(Date.now() - 60 * 60 * 1000) } }
    })

    if (recent >= MAX_RESET_CODES_PER_HOUR) return res.json(reply)

    const code = await issueOtp(user.id, 'reset')

    try {
      await sendOtpEmail(email, code, config.otp.expiryMinutes, 'reset')
    } catch (mailError) {
      // Not reported to the browser: that would show that the account exists
      console.error('Reset email failed:', mailError.message)
    }

    return res.json(reply)
  } catch (error) {
    console.error('Forgot password failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// POST /api/auth/reset-password   body: { email, code, password }
// Checks the code, then sets the new password. It does NOT sign the person in: they log in with the new password.
// Every wrong, expired, used or unknown code gets the same answer (INVALID_CODE), so the answers reveal nothing.
// The password rules are checked first, so a weak password does not use up one of the 5 attempts of the code.
// All of it, the new password, the end of old sessions and the retired codes, happens in one transaction.
// ---------------------------------------------------------------
router.post('/reset-password', async (req, res) => {
  const data = parseBody(resetSchema, req.body, res)
  if (!data) return

  const { status, email } = classifyEmail(data.email)

  if (status === 'invalid') {
    return fail(res, 400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  const strength = checkPassword(data.password, email)

  if (!strength.ok) {
    return fail(res, 400, 'WEAK_PASSWORD', `Password is too weak. ${strength.problems[0]}`, {
      field: 'password',
      problems: strength.problems
    })
  }

  const badCode = () =>
    fail(res, 400, 'INVALID_CODE', 'That code is not correct or has expired. Request a new code if it keeps failing.')

  try {
    const user = await User.findOne({
      where: { email, is_verified: true },
      attributes: ['id', 'password_hash'],
      raw: true
    })

    if (!user) {
      await bcrypt.compare(data.code, DUMMY_HASH)
      return badCode()
    }

    const otp = await OtpCode.findOne({
      where: {
        user_id: user.id,
        purpose: 'reset',
        used_at: null,
        expires_at: { [Op.gt]: new Date() },
        attempts: { [Op.lt]: config.otp.maxAttempts }
      },
      attributes: ['id', 'code_hash'],
      order: [['created_at', 'DESC']],
      raw: true
    })

    if (!otp) {
      await bcrypt.compare(data.code, DUMMY_HASH)
      return badCode()
    }

    // Count the attempt first, atomically, so parallel guesses cannot beat the limit
    const attemptsUsed = await countAttempt(otp.id)

    if (attemptsUsed === null) return badCode()

    if (!(await bcrypt.compare(data.code, otp.code_hash))) return badCode()

    if (await bcrypt.compare(data.password, user.password_hash)) {
      return fail(res, 400, 'SAME_PASSWORD', 'Choose a password that is different from your current one.')
    }

    const newHash = await bcrypt.hash(data.password, 10)

    await sequelize.transaction(async (transaction) => {
      const row = await OtpCode.findByPk(otp.id, { transaction, lock: transaction.LOCK.UPDATE })

      if (!row || row.used_at) throw new RouteStop(400, 'INVALID_CODE', 'invalid')

      await row.update({ used_at: new Date() }, { transaction })

      // password_changed_at ends every login made before this moment (see requireAuth)
      await User.update({ password_hash: newHash, password_changed_at: new Date() }, { where: { id: user.id }, transaction })

      // No other open code of this account can be used any more
      await OtpCode.update({ used_at: new Date() }, { where: { user_id: user.id, used_at: null }, transaction })
    })

    // A notice for the owner of the mailbox. A failure here never undoes the reset.
    sendPasswordChangedEmail(email).catch((mailError) => console.error('Password notice failed:', mailError.message))

    return res.json({ message: 'Your password was updated. Log in with your new password.', email })
  } catch (error) {
    if (error instanceof RouteStop) return badCode()

    console.error('Reset password failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// GET /api/auth/providers  (tells the browser whether to show the Google button)
// The Google client id is public by design, it only says which app the sign-in is for.
// ---------------------------------------------------------------
router.get('/providers', (req, res) => {
  return res.json({ google: googleClient ? { clientId: config.google.clientId } : null })
})

// ---------------------------------------------------------------
// POST /api/auth/google   body: { credential }
// credential is the ID token Google gives the browser after the person picks a Google account.
// A good token signs the person in straight away (no OTP, no second login): Google already proved the mailbox.
// ---------------------------------------------------------------
router.post('/google', async (req, res) => {
  if (!googleClient) {
    return fail(res, 503, 'GOOGLE_NOT_CONFIGURED', 'Sign in with Google is not set up on this server.')
  }

  const credential = req.body && typeof req.body.credential === 'string' ? req.body.credential : ''

  if (!credential || credential.length > 4096) {
    return fail(res, 400, 'VALIDATION_ERROR', 'The Google sign-in did not finish. Please try again.')
  }

  let payload

  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: config.google.clientId })
    payload = ticket.getPayload()
  } catch {
    return fail(res, 401, 'GOOGLE_TOKEN_INVALID', 'Google sign-in failed. Please try again.')
  }

  if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
    return fail(res, 401, 'GOOGLE_EMAIL_UNVERIFIED', 'The email of this Google account is not verified.')
  }

  try {
    const { user, isNewAccount } = await findOrCreateGoogleUser({ sub: payload.sub, email: payload.email })

    return res.json({
      token: signToken(user),
      user: formatUser(user),
      isNewAccount
    })
  } catch (error) {
    if (error.code === 'INVALID_EMAIL') return fail(res, 400, 'INVALID_EMAIL', error.message)
    if (error.code === 'GOOGLE_ACCOUNT_MISMATCH') return fail(res, 409, 'GOOGLE_ACCOUNT_MISMATCH', error.message)

    console.error('Google sign-in failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

// ---------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------
router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: formatUser(req.user) })
})

// ---------------------------------------------------------------
// DELETE /api/auth/account   body: { confirmEmail }
// Deletes the signed-in person's account (plan Section 8: account deletion).
//   - The account row goes, and its OTP codes go with it (ON DELETE CASCADE).
//   - Their notifications go (they are stored under the activity hash, so they are found and removed that way).
//   - Their posts, me-toos and votes STAY. They hold no link to the account, so after the deletion nobody can
//     connect them to anybody. Staff history (audit rows, polls, responses) keeps its rows with the staff id blanked.
// The person must type their own email to confirm. The last admin cannot delete the account, because nobody
// could manage the system afterwards. A banned account cannot be deleted, so a ban cannot be dodged by deleting.
// ---------------------------------------------------------------
const deleteAccountSchema = z.object({
  confirmEmail: z.string().min(1).max(254)
})

router.delete('/account', requireAuth, async (req, res) => {
  const data = parseBody(deleteAccountSchema, req.body, res)
  if (!data) return

  if (data.confirmEmail.trim().toLowerCase() !== String(req.user.email).toLowerCase()) {
    return fail(res, 400, 'CONFIRMATION_MISMATCH', 'Type your account email exactly to confirm.', {
      field: 'confirmEmail'
    })
  }

  try {
    await sequelize.transaction(async (transaction) => {
      // Lock the row so two deletions (or a role change) at the same moment cannot disagree
      const locked = await User.findByPk(req.user.id, {
        attributes: ['id', 'role'],
        transaction,
        lock: transaction.LOCK.UPDATE
      })

      if (!locked) {
        throw new RouteStop(401, 'INVALID_TOKEN', 'Invalid session. Please log in again.')
      }

      const banned = await BannedPseudonym.findByPk(authorHash(req.user.id), { attributes: ['author_hash'], transaction })

      if (banned) {
        throw new RouteStop(403, 'BANNED', 'This account is restricted, so it cannot be deleted.')
      }

      if (locked.role === 'admin') {
        const others = await User.count({
          where: { role: 'admin', is_verified: true, id: { [Op.ne]: req.user.id } },
          transaction
        })

        if (others === 0) {
          throw new RouteStop(409, 'LAST_ADMIN', 'You are the only admin. Make another admin first, then delete this account.')
        }
      }

      await Notification.destroy({ where: { recipient_hash: activityHash(req.user.id) }, transaction })

      // The OTP codes go with the account (ON DELETE CASCADE)
      await User.destroy({ where: { id: req.user.id }, transaction })
    })

    return res.json({ message: 'Your account was deleted. Your posts stay, and nothing links them to you.' })
  } catch (error) {
    if (error instanceof RouteStop) return fail(res, error.status, error.code, error.message, error.extra)

    console.error('Delete account failed:', error.message)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.')
  }
})

export default router