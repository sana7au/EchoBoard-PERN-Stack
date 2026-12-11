import { Op, Transaction, fn, col } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { Building, Department, Poll, PollOption, PollVote, PollVoteOption } from '../db/models.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The status of a poll worked out from its dates, so it is right even in the minute before the cron job runs.
export function effectiveStatus(poll, now = Date.now()) {
  if (poll.status === 'closed' || new Date(poll.closes_at).getTime() <= now) return 'closed'
  if (new Date(poll.opens_at).getTime() > now) return 'upcoming'
  return 'open'
}

// The same rule as a Sequelize "where" fragment: polls whose effective status is open, upcoming or closed.
export function statusWhere(status, now = new Date()) {
  if (status === 'closed') {
    return { [Op.or]: [{ status: 'closed' }, { closes_at: { [Op.lte]: now } }] }
  }

  if (status === 'upcoming') {
    return { status: { [Op.ne]: 'closed' }, closes_at: { [Op.gt]: now }, opens_at: { [Op.gt]: now } }
  }

  return { status: { [Op.ne]: 'closed' }, closes_at: { [Op.gt]: now }, opens_at: { [Op.lte]: now } }
}

// Adds what a poll card needs to plain poll rows: effective_status, target_label (a department, a building or a
// course name), option_count and vote_count. Staff ids (created_by) are never touched here.
export async function describePolls(rows) {
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.id)
  const targets = (type) =>
    rows.filter((row) => row.target_type === type && UUID_PATTERN.test(row.target_id || '')).map((row) => row.target_id)

  const countBy = (Model, column) =>
    Model.findAll({
      attributes: [column, [fn('COUNT', col('id')), 'total']],
      where: { [column]: { [Op.in]: ids } },
      group: [column],
      raw: true
    })

  const [departments, buildings, optionCounts, voteCounts] = await Promise.all([
    Department.findAll({ attributes: ['id', 'name'], where: { id: { [Op.in]: targets('department') } }, raw: true }),
    Building.findAll({ attributes: ['id', 'name'], where: { id: { [Op.in]: targets('facility') } }, raw: true }),
    countBy(PollOption, 'poll_id'),
    countBy(PollVote, 'poll_id')
  ])

  const departmentNames = new Map(departments.map((row) => [row.id, row.name]))
  const buildingNames = new Map(buildings.map((row) => [row.id, row.name]))
  const options = new Map(optionCounts.map((row) => [row.poll_id, Number(row.total)]))
  const votes = new Map(voteCounts.map((row) => [row.poll_id, Number(row.total)]))

  const labelFor = (row) => {
    if (row.target_type === 'department') return departmentNames.get(row.target_id) || 'Removed department'
    if (row.target_type === 'facility') return buildingNames.get(row.target_id) || 'Removed building'
    if (row.target_type === 'course') return row.target_id
    return 'Whole campus'
  }

  return rows.map((row) => ({
    ...row,
    effective_status: effectiveStatus(row),
    target_label: labelFor(row),
    option_count: options.get(row.id) || 0,
    vote_count: votes.get(row.id) || 0
  }))
}

// Results split by department (FR29, H17).
// A department group is only returned when it has at least MIN_GROUP_SIZE voters, so a small group
// cannot be identified. Smaller groups are left out completely: no name, no numbers. Only the count of
// hidden groups is given, so the page can say that something is hidden.
// optionRows: the option rows of the tally (id, position), so every group lists the options in poll order.
// A failure here must never break the main results, so it is logged and the split is simply left out.
async function loadDepartmentSplit(pollId, optionRows, transaction) {
  try {
    const minGroupSize = config.minGroupSize

    const voters = await PollVote.findAll({
      attributes: ['voter_department_id', [fn('COUNT', col('id')), 'voters']],
      where: { poll_id: pollId, voter_department_id: { [Op.ne]: null } },
      group: ['voter_department_id'],
      raw: true,
      transaction
    })

    const departments = await Department.findAll({
      attributes: ['id', 'code', 'name'],
      where: { id: { [Op.in]: voters.map((row) => row.voter_department_id) } },
      raw: true,
      transaction
    })

    const named = new Map(departments.map((row) => [row.id, row]))

    const found = voters
      .filter((row) => named.has(row.voter_department_id))
      .map((row) => ({ ...named.get(row.voter_department_id), voters: Number(row.voters) }))
      .sort((a, b) => b.voters - a.voters || a.name.localeCompare(b.name))

    const big = found.filter((row) => row.voters >= minGroupSize)
    const hiddenGroups = found.length - big.length

    // Option counts are only read for the groups that are allowed to show
    let tallies = []

    if (big.length > 0) {
      tallies = await PollVoteOption.findAll({
        attributes: [
          'option_id',
          [col('vote.voter_department_id'), 'department_id'],
          [fn('COUNT', col('poll_vote_options.vote_id')), 'votes']
        ],
        include: [
          {
            model: PollVote,
            as: 'vote',
            attributes: [],
            required: true,
            where: { poll_id: pollId, voter_department_id: { [Op.in]: big.map((row) => row.id) } }
          }
        ],
        group: ['vote.voter_department_id', 'poll_vote_options.option_id'],
        raw: true,
        transaction
      })
    }

    const groups = big.map((group) => {
      const votesByOption = new Map(
        tallies.filter((row) => row.department_id === group.id).map((row) => [row.option_id, Number(row.votes)])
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
export async function loadResults(pollId) {
  const row = await Poll.findByPk(pollId, {
    attributes: ['id', 'poll_type', 'show_live', 'status', 'opens_at', 'closes_at'],
    raw: true
  })

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Poll not found.')
  }

  const status = effectiveStatus(row)
  const closed = status === 'closed'

  const base = {
    pollId: row.id,
    type: row.poll_type,
    status,
    closesAt: row.closes_at,
    serverTime: new Date().toISOString()
  }

  if (!row.show_live && !closed) {
    return { ...base, visible: false, message: 'The results are hidden until this poll closes.' }
  }

  // One snapshot (REPEATABLE READ), so the options and the voter total always come from the same moment
  const snapshot = await sequelize.transaction(
    { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
    async (transaction) => {
      const options = await PollOption.findAll({
        attributes: ['id', 'option_text', 'position'],
        where: { poll_id: pollId },
        order: [['position', 'ASC']],
        raw: true,
        transaction
      })

      const counted = await PollVoteOption.findAll({
        attributes: ['option_id', [fn('COUNT', col('vote_id')), 'votes']],
        where: { option_id: { [Op.in]: options.map((option) => option.id) } },
        group: ['option_id'],
        raw: true,
        transaction
      })

      const totalVotes = await PollVote.count({ where: { poll_id: pollId }, transaction })
      const split = await loadDepartmentSplit(pollId, options, transaction)

      const votesByOption = new Map(counted.map((entry) => [entry.option_id, Number(entry.votes)]))

      return { options, votesByOption, totalVotes, split }
    }
  )

  const { options, votesByOption, totalVotes, split } = snapshot

  return {
    ...base,
    visible: true,
    totalVotes,
    // percent = share of the people who voted (a multiple choice poll can add up to more than 100)
    options: options.map((option) => {
      const votes = votesByOption.get(option.id) || 0

      return {
        id: option.id,
        text: option.option_text,
        position: option.position,
        votes,
        percent: totalVotes > 0 ? Math.round((votes / totalVotes) * 1000) / 10 : 0
      }
    }),
    // Department breakdown with the minimum group size rule (null if it could not be loaded)
    split
  }
}