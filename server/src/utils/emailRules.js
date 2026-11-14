// Email rules (plan Section 2.3)
// This is only a format check. The OTP is what proves the person owns the mailbox.

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/
const EDU_DOMAIN_PATTERN = /\.edu(\.[a-z]{2})?$/

/**
 * Returns { status, email }
 *   status: 'student' | 'guest' | 'invalid'
 *   email:  trimmed, lowercased email (empty string when the input is not a string)
 */
export function classifyEmail(rawEmail) {
  if (typeof rawEmail !== 'string') {
    return { status: 'invalid', email: '' }
  }

  const email = rawEmail.trim().toLowerCase()

  if (email.length === 0 || email.length > 254 || email.includes('..')) {
    return { status: 'invalid', email }
  }

  if (!EMAIL_PATTERN.test(email)) {
    return { status: 'invalid', email }
  }

  const domain = email.split('@')[1]

  if (EDU_DOMAIN_PATTERN.test(domain)) {
    return { status: 'student', email }
  }

  return { status: 'guest', email }
}