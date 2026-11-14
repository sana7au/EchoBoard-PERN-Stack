import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pool from './pool.js'
import config from '../config/env.js'
import { runSeed } from './seed.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function resetDatabase() {
  if (config.nodeEnv === 'production') {
    throw new Error('db:reset is blocked when NODE_ENV is production.')
  }

  const schemaSql = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8')
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // Drop everything (all tables, present and future) and start clean
    await client.query('DROP SCHEMA IF EXISTS public CASCADE')
    await client.query('CREATE SCHEMA public')
    await client.query('GRANT ALL ON SCHEMA public TO public')

    // Rebuild every table from schema.sql
    await client.query(schemaSql)

    // Fill with seed data
    await runSeed(client)

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  // Print a summary so it is easy to see that the rebuild worked
  const tables = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`
  )

  console.log('\nTables created:')
  for (const row of tables.rows) {
    const count = await pool.query(`SELECT COUNT(*)::int AS total FROM "${row.table_name}"`)
    console.log(`  ${row.table_name.padEnd(20)} ${count.rows[0].total} rows`)
  }

  const extension = await pool.query(`SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`)
  console.log(`\nExtension pg_trgm: ${extension.rowCount === 1 ? 'enabled' : 'MISSING'}`)
  console.log('\nDatabase reset complete.')
}

resetDatabase()
  .catch((error) => {
    console.error('Database reset failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })