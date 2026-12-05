import pool from './pool.js'

// One-time update for a database that was created before the password reset flow.
// 1. users.password_changed_at: the moment of the last password change, it ends logins made before it.
// 2. otp_codes may now have the purpose "reset".
// Safe to run again: it changes nothing the second time.
//
//   node src/db/addPasswordResetSupport.js
//
// (npm run db:reset builds both by itself, because schema.sql has them. Use this script only when you want
// to keep the data you already have.)

async function run() {
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ')

  await pool.query('ALTER TABLE otp_codes DROP CONSTRAINT IF EXISTS otp_purpose_check')
  await pool.query(
    `ALTER TABLE otp_codes
     ADD CONSTRAINT otp_purpose_check CHECK (purpose IN ('register', 'login', 'upgrade', 'reset'))`
  )

  const column = await pool.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password_changed_at'`
  )
  const constraint = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'otp_purpose_check'`
  )

  const ready = column.rowCount === 1 && constraint.rows[0] && constraint.rows[0].definition.includes("'reset'")

  console.log(ready ? 'Password reset support is ready.' : 'Something was not created. Check the messages above.')
}

run()
  .catch((error) => {
    console.error('Update failed:', error.message)
    process.exitCode = 1
  })
  .finally(() => pool.end())