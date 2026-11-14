import jwt from 'jsonwebtoken'
import pool from '../db/pool.js'
import config from '../config/env.js'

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
      `SELECT id, email, role, department_id, is_verified
       FROM users
       WHERE id = $1`,
      [payload.sub]
    )

    if (result.rowCount === 0 || !result.rows[0].is_verified) {
      return unauthorized(res, 'INVALID_TOKEN', 'Invalid session. Please log in again.')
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