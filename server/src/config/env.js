import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Always load server/.env no matter which folder the command is run from
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true })

const required = ['DB_USER', 'DB_HOST', 'DB_NAME', 'DB_PASSWORD', 'DB_PORT']
const missing = required.filter((key) => !process.env[key])

if (missing.length > 0) {
  throw new Error(`Missing environment variables in server/.env: ${missing.join(', ')}`)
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
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  db: {
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: String(process.env.DB_PASSWORD),
    port: toInt(process.env.DB_PORT, 5432)
  },
  minGroupSize: toInt(process.env.MIN_GROUP_SIZE, 5),
  clusterThreshold: toFloat(process.env.CLUSTER_THRESHOLD, 0.35),
  editWindowMinutes: toInt(process.env.EDIT_WINDOW_MINUTES, 10),
  demoPassword: process.env.DEMO_PASSWORD || 'Demo@1234'
}

export default config