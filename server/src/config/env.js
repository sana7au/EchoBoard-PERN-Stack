import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Always load server/.env locally without overriding platform-injected variables (e.g. Railway)
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true })

const databaseUrl = (process.env.DATABASE_URL || '').trim()
const required = ['JWT_SECRET', 'HMAC_SECRET', ...(databaseUrl ? [] : ['DB_USER', 'DB_HOST', 'DB_NAME', 'DB_PASSWORD', 'DB_PORT'])]
const missing = required.filter((key) => !process.env[key])

if (missing.length > 0) {
  throw new Error(`Missing environment variables in server/.env: ${missing.join(', ')}`)
}

if (process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}

if (process.env.HMAC_SECRET.length < 32) {
  throw new Error('HMAC_SECRET must be at least 32 characters long.')
}

if (process.env.HMAC_SECRET === process.env.JWT_SECRET) {
  throw new Error('HMAC_SECRET must be different from JWT_SECRET.')
}

const toInt = (value, fallback) => {
  const parsed = parseInt(value, 10)
  return Number.isNaN(parsed) ? fallback : parsed
}

const toFloat = (value, fallback) => {
  const parsed = parseFloat(value)
  return Number.isNaN(parsed) ? fallback : parsed
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 5000),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  db: {
    url: databaseUrl,
    ssl: process.env.DB_SSL === 'true' || /sslmode=require/.test(databaseUrl),
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: String(process.env.DB_PASSWORD || ''),
    port: toInt(process.env.DB_PORT, 5432)
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: '2h'
  },
  hmacSecret: process.env.HMAC_SECRET,
  rateLimit: {
    authWindowMs: 15 * 60 * 1000,
    authMax: toInt(process.env.AUTH_RATE_LIMIT_MAX, 100)
  },
  // Sign in with Google (optional). Leave GOOGLE_CLIENT_ID empty to hide the Google button.
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim()
  },
  otp: {
    expiryMinutes: 10,
    maxAttempts: 5,
    resendSeconds: 60
  },
  mail: {
    host: process.env.SMTP_HOST || '',
    port: toInt(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    brevoKey: (process.env.BREVO_API_KEY || '').trim(),
    // Gmail and most providers only accept the address that signed in, so it is the default sender
    from:
      process.env.MAIL_FROM ||
      (process.env.SMTP_USER ? `EchoBoard <${process.env.SMTP_USER}>` : 'EchoBoard <no-reply@echoboard.local>')
  },
  minGroupSize: toInt(process.env.MIN_GROUP_SIZE, 5),
  clusterThreshold: toFloat(process.env.CLUSTER_THRESHOLD, 0.35),
  editWindowMinutes: toInt(process.env.EDIT_WINDOW_MINUTES, 10),
  postsPerHour: toInt(process.env.POSTS_PER_HOUR, 5),
  duplicateSimilarity: toFloat(process.env.DUPLICATE_SIMILARITY, 0.8),
  demoPassword: process.env.DEMO_PASSWORD || 'Demo@1234'
}

export default config