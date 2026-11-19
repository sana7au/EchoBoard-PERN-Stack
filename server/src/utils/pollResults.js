import { AppError } from '../middleware/errors.js'

// The status of a poll worked out from its dates, so it is right even in the minute before the cron job runs.
export const EFFECTIVE_STATUS = `CASE WHEN p.status = 'closed' OR p.closes_at <= NOW() THEN 'closed'
              WHEN p.opens_at > NOW() THEN 'upcoming'
              ELSE 'open' END`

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
    }))
  }
}