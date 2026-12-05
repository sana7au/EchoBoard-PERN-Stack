import jwt from 'jsonwebtoken'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { activityHash, authorHash } from '../utils/hmac.js'

function unauthorized(res, code, message) {
  return res.status(401).json({ error: { code, message } })
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    return unauthorized(res, 'NO_TOKEN', 'Please log in first.')
  }

  let payload

  try {
    payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] })
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return unauthorized(res, 'TOKEN_EXPIRED', 'Your session has expired. Please log in again.')
    }
    return unauthorized(res, 'INVALID_TOKEN', 'Invalid session. Please log in again.')
  }

  try {
    const result = await pool.query(
      `SELECT id, email, role, department_id, is_verified, password_changed_at
       FROM users
       WHERE id = $1`,
      [payload.sub]
    )

    if (result.rowCount === 0 || !result.rows[0].is_verified) {
      return unauthorized(res, 'INVALID_TOKEN', 'Invalid session. Please log in again.')
    }

    // A token made before the last password change is no longer valid (it was issued to someone who knew the old
    // password). Compared in whole seconds, because a token only stores whole seconds.
    const changedAt = result.rows[0].password_changed_at

    if (changedAt && payload.iat < Math.floor(new Date(changedAt).getTime() / 1000)) {
      return unauthorized(res, 'INVALID_TOKEN', 'Your password was changed. Please log in again.')
    }

    req.user = result.rows[0]
    return next()
  } catch (error) {
    console.error('Auth check failed:', error.message)
    return res.status(500).json({
      error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' }
    })
  }
}

// For public routes that can show a little extra to a signed-in person (their own me-toos, posts and votes).
// A missing, expired or invalid token is simply treated as a visitor. It never produces an error.
// req.viewer stays on the server: the hashes are used to look up the person's own marks, and userId is only
// used to work out the per-poll voter hash. None of it is ever sent to the client.
export function attachViewer(req, res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme === 'Bearer' && token) {
    try {
      const payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] })

      req.viewer = {
        userId: payload.sub,
        authorHash: authorHash(payload.sub),
        activityHash: activityHash(payload.sub)
      }
    } catch {
      // not a usable token: carry on as a visitor
    }
  }

  return next()
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return unauthorized(res, 'NO_TOKEN', 'Please log in first.')
    }

    if (allowedRoles.includes(req.user.role)) {
      return next()
    }

    if (req.user.role === 'guest') {
      return res.status(403).json({
        error: {
          code: 'GUEST_VIEW_ONLY',
          message: 'This account is view only. Verify a university email to take part.'
        }
      })
    }

    return res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'You do not have permission to do this.' }
    })
  }
}

export const requireStudent = requireRole('student', 'moderator', 'admin')
export const requireStaff = requireRole('moderator', 'admin')
export const requireAdmin = requireRole('admin')

export async function checkNotBanned(req, res, next) {
  if (!req.user) {
    return unauthorized(res, 'NO_TOKEN', 'Please log in first.')
  }

  try {
    const hash = authorHash(req.user.id)
    const result = await pool.query('SELECT 1 FROM banned_pseudonyms WHERE author_hash = $1', [hash])

    if (result.rowCount > 0) {
      return res.status(403).json({
        error: { code: 'BANNED', message: 'This account is no longer allowed to take part.' }
      })
    }

    req.authorHash = hash
    req.activityHash = activityHash(req.user.id)
    return next()
  } catch (error) {
    console.error('Banned check failed:', error.message)
    return res.status(500).json({
      error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' }
    })
  }
}