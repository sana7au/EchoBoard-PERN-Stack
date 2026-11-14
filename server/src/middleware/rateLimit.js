import rateLimit from 'express-rate-limit'
import config from '../config/env.js'

// 100 requests per 15 minutes per IP on auth routes (plan Section 8.2).
// check-email is skipped because the gate modal calls it while the person types.
// It is a pure format check and touches no account data.
export const authLimiter = rateLimit({
  windowMs: config.rateLimit.authWindowMs,
  limit: config.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.path === '/check-email',
  handler: (req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again in a few minutes.' }
    })
  }
})