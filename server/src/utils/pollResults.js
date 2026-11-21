import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'

// The status of a poll worked out from its dates, so it is right even in the minute before the cron job runs.
export const EFFECTIVE_STATUS = `CASE WHEN p.status = 'closed' OR p.closes_at <= NOW() THEN 'closed'
              WHEN p.opens_at > NOW() THEN 'upcoming'
              ELSE 'open' END`

// Results split by department (FR29, H17).
// A department group is only returned when it has at least MIN_GROUP_SIZE voters, so a small group
// cannot be identified. Smaller groups are left out completely: no name, no numbers. Only the count of
// hidden groups is given, so the page can say that something is hidden.
// optionRows: the option rows of the tally (id, position), so every group lists the options in poll order.
// A failure here must never break the main results, so it is logged and the split is simply left out.
async function loadDepartmentSplit(db, pollId, optionRows) {
  try {
    const minGroupSize = config.minGroupSize

    const found = await db.query(
      `SELECT d.id, d.code, d.name, COUNT(*)::int AS voters
       FROM poll_votes pv
       JOIN departments d ON d.id = pv.voter_department_id
       WHERE pv.poll_id = $1
       GROUP BY d.id
       ORDER BY voters DESC, d.name ASC`,
      [pollId]
    )

    const big = found.rows.filter((row) => row.voters >= minGroupSize)
    const hiddenGroups = found.rows.length - big.length

    // Option counts are only read for the groups that are allowed to show
    let tallies = []

    if (big.length > 0) {
      const counted = await db.query(
        `SELECT pv.voter_department_id AS department_id, vo.option_id, COUNT(*)::int AS votes
         FROM poll_votes pv
         JOIN poll_vote_options vo ON vo.vote_id = pv.id
         WHERE pv.poll_id = $1 AND pv.voter_department_id = ANY($2::uuid[])
         GROUP BY pv.voter_department_id, vo.option_id`,
        [pollId, big.map((row) => row.id)]
      )

      tallies = counted.rows
    }

    const groups = big.map((group) => {
      const votesByOption = new Map(
        tallies.filter((row) => row.department_id === group.id).map((row) => [row.option_id, row.votes])
      )

      return {
        departmentId: group.id,
        code: group.code,
        name: group.name,
        voters: group.voters,
        options: optionRows.map((option) => {
          const votes = votesByOption.get(option.id) || 0

          return {
            id: option.id,
            votes,
            percent: Math.min(100, Math.round((votes / group.voters) * 1000) / 10)
          }
        })
      }
    })

    return { minGroupSize, groups, hiddenGroups }
  } catch (error) {
    console.error('Department split failed:', error.message)
    return null
  }
}

// The results of one poll. Used by the results route, by the vote answer and by the live updates (Socket.io),
// so all three always follow the same rule:
// a poll that hides its results gives away nothing while it is open: no counts, no percentages and not even
// the number of voters. The numbers are simply not in the answer, so they cannot be read from anywhere.
export async function loadResults(db, pollId) {
  const poll = await db.query(
    `SELECT p.id, p.poll_type, p.show_live, p.closes_at, ${EFFECTIVE_STATUS} AS effective_status
     FROM polls p
     WHERE p.id = $1`,
    [pollId]
  )

  if (poll.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }

  const row = poll.rows[0]
  const closed = row.effective_status === 'closed'

  const base = {
    pollId: row.id,
    type: row.poll_type,
    status: row.effective_status,
    closesAt: row.closes_at,
    serverTime: new Date().toISOString()
  }

  if (!row.show_live && !closed) {
    return { ...base, visible: false, message: 'The results are hidden until this poll closes.' }
  }

  // One statement, so the options and the voter total always come from the same moment
  const tally = await db.query(
    `SELECT o.id, o.option_text, o.position,
            COUNT(vo.vote_id)::int AS votes,
            (SELECT COUNT(*)::int FROM poll_votes pv WHERE pv.poll_id = o.poll_id) AS total_votes
     FROM poll_options o
     LEFT JOIN poll_vote_options vo ON vo.option_id = o.id
     WHERE o.poll_id = $1
     GROUP BY o.id
     ORDER BY o.position ASC`,
    [pollId]
  )

  const totalVotes = tally.rows.length > 0 ? tally.rows[0].total_votes : 0
  const split = await loadDepartmentSplit(db, pollId, tally.rows)

  return {
    ...base,
    visible: true,
    totalVotes,
    // percent = share of the people who voted (a multiple choice poll can add up to more than 100)
    options: tally.rows.map((option) => ({
      id: option.id,
      text: option.option_text,
      position: option.position,
      votes: option.votes,
      percent: totalVotes > 0 ? Math.round((option.votes / totalVotes) * 1000) / 10 : 0
    })),
    // Department breakdown with the minimum group size rule (null if it could not be loaded)
    split
  }
}