import pool from './pool.js'
import config from '../config/env.js'
import { loadResults } from '../utils/pollResults.js'

// H17 check: a group below MIN_GROUP_SIZE is hidden and a group at MIN_GROUP_SIZE is shown.
//
//   node src/db/splitCheck.js                run the check and delete the test poll
//   node src/db/splitCheck.js --keep         keep the poll so you can open it in the browser
//   node src/db/splitCheck.js --second=5     give the second department 5 voters (both groups should show)
//
// Run it from the server folder. The test poll only uses fake voter hashes, so no real account is touched.

const keep = process.argv.includes('--keep')
const secondArg = process.argv.find((arg) => arg.startsWith('--second='))

const min = config.minGroupSize
const secondVoters = secondArg ? Number.parseInt(secondArg.split('=')[1], 10) : min - 1

const PLAN = [
  { code: 'CS', voters: min, option: 0 },
  { code: 'EE', voters: secondVoters, option: 1 }
]

async function run() {
  if (min < 2) {
    throw new Error('MIN_GROUP_SIZE must be at least 2 for this check.')
  }

  if (!Number.isInteger(secondVoters) || secondVoters < 1) {
    throw new Error('--second must be a whole number from 1.')
  }

  const departments = await pool.query('SELECT id, code FROM departments WHERE code = ANY($1::text[])', [
    PLAN.map((item) => item.code)
  ])
  const departmentId = Object.fromEntries(departments.rows.map((row) => [row.code, row.id]))

  for (const item of PLAN) {
    if (!departmentId[item.code]) {
      throw new Error(`Department ${item.code} is missing. Run npm run db:reset first.`)
    }
  }

  const created = await pool.query(
    `INSERT INTO polls (question, poll_type, target_type, show_live, status, closes_at)
     VALUES ($1, 'single', 'campus', TRUE, 'open', NOW() + INTERVAL '1 day')
     RETURNING id`,
    ['Split check: is the campus Wi-Fi fast enough?']
  )

  const pollId = created.rows[0].id

  try {
    const options = await pool.query(
      `INSERT INTO poll_options (poll_id, option_text, position)
       VALUES ($1, 'Yes', 0), ($1, 'No', 1)
       RETURNING id, position`,
      [pollId]
    )

    const optionByPosition = Object.fromEntries(options.rows.map((row) => [row.position, row.id]))

    let counter = 0

    for (const item of PLAN) {
      for (let index = 0; index < item.voters; index += 1) {
        counter += 1

        const vote = await pool.query(
          `INSERT INTO poll_votes (poll_id, voter_hash, voter_department_id)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [pollId, `splitcheck-${pollId}-${counter}`, departmentId[item.code]]
        )

        await pool.query('INSERT INTO poll_vote_options (vote_id, option_id) VALUES ($1, $2)', [
          vote.rows[0].id,
          optionByPosition[item.option]
        ])
      }
    }

    const results = await loadResults(pool, pollId)
    const split = results.split

    console.log(`\nMinimum group size: ${min}`)
    console.log(`Total voters: ${results.totalVotes}`)

    if (!split) {
      throw new Error('The split was not returned. Check the server log for the reason.')
    }

    console.log(`Groups shown: ${split.groups.map((group) => `${group.code} (${group.voters} voters)`).join(', ') || 'none'}`)
    console.log(`Groups hidden: ${split.hiddenGroups}`)

    let passed = true

    for (const item of PLAN) {
      const shown = split.groups.some((group) => group.code === item.code)
      const shouldShow = item.voters >= min
      const ok = shown === shouldShow

      if (!ok) passed = false

      console.log(
        `  ${ok ? 'PASS' : 'FAIL'}  ${item.code} with ${item.voters} voters is ${shown ? 'shown' : 'hidden'} (expected ${shouldShow ? 'shown' : 'hidden'})`
      )
    }

    console.log(passed ? '\nAll checks passed.' : '\nSome checks failed.')

    if (!passed) process.exitCode = 1

    if (keep) {
      console.log(`\nPoll kept. Open it at: http://localhost:5173/polls/${pollId}`)
    }
  } finally {
    if (!keep) {
      // Options, votes and chosen options are removed by ON DELETE CASCADE
      await pool.query('DELETE FROM polls WHERE id = $1', [pollId])
    }
  }
}

run()
  .catch((error) => {
    console.error('Split check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })