import pg from 'pg'
import config from '../config/env.js'

const { Pool } = pg

const pool = new Pool({
  user: config.db.user,
  host: config.db.host,
  database: config.db.database,
  password: config.db.password,
  port: config.db.port,
  max: 10,
  idleTimeoutMillis: 30000
})

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message)
})

export default pool