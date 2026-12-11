import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { Op } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { User, OtpCode } from '../db/models.js'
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

const COLUMNS = ['id', 'email', 'role', 'department_id', 'is_verified', 'google_sub']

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

  // A Google id match wins over an email match
  const user =
    (await User.findOne({ where: { google_sub: sub }, attributes: COLUMNS, raw: true })) ||
    (await User.findOne({ where: { email }, attributes: COLUMNS, raw: true }))

  if (user) {
    // Signed in with Google before
    if (user.google_sub === sub) return { user, isNewAccount: false }

    // Same email, but already tied to a different Google account
    if (user.google_sub) throw problem('GOOGLE_ACCOUNT_MISMATCH', 'This email is linked to a different Google account.')

    if (user.is_verified) {
      await User.update({ google_sub: sub }, { where: { id: user.id, google_sub: { [Op.is]: null } } })
      return { user: { ...user, google_sub: sub }, isNewAccount: false }
    }

    // Unverified signup: Google proves the mailbox, so verify it and cancel the password that was set
    const unusable = await unusablePasswordHash()

    await sequelize.transaction(async (transaction) => {
      await User.update(
        { google_sub: sub, is_verified: true, password_hash: unusable },
        { where: { id: user.id }, transaction }
      )
      await OtpCode.update(
        { used_at: new Date() },
        { where: { user_id: user.id, used_at: { [Op.is]: null } }, transaction }
      )
    })

    return { user: { ...user, google_sub: sub, is_verified: true }, isNewAccount: false }
  }

  try {
    const created = await User.create({
      email,
      password_hash: await unusablePasswordHash(),
      role: status,
      is_verified: true,
      google_sub: sub
    })

    return { user: created.get({ plain: true }), isNewAccount: true }
  } catch (error) {
    // Two sign-ins at the very same moment: the second one finds the account the first one made
    if (error.name === 'SequelizeUniqueConstraintError') return findOrCreateGoogleUser({ sub, email })
    throw error
  }
}