import cron from 'node-cron'
import { Op } from 'sequelize'
import { Poll } from '../db/models.js'
import { publishPollUpdate } from '../realtime/pollSocket.js'

// Moves polls through their life: upcoming -> open -> closed.
// The API also works the status out from the dates, so a poll never looks open after its closing time.
// This job writes the result into the table, so the Completed tab can rely on the stored status.
// It also tells everyone watching a poll (Socket.io) when it opens or closes. That is the moment a poll that
// hid its results shows them.
export async function updatePollStatuses() {
  const now = new Date()

  // A poll whose start time has come (and has not ended yet) opens
  const [openedCount, openedRows] = await Poll.update(
    { status: 'open' },
    {
      where: { status: 'upcoming', opens_at: { [Op.lte]: now }, closes_at: { [Op.gt]: now } },
      returning: true
    }
  )

  // A poll whose closing time has passed closes (this includes an upcoming poll that was never opened)
  const [closedCount, closedRows] = await Poll.update(
    { status: 'closed' },
    {
      where: { status: { [Op.ne]: 'closed' }, closes_at: { [Op.lte]: now } },
      returning: true
    }
  )

  return {
    opened: openedCount,
    closed: closedCount,
    openedIds: openedRows.map((row) => row.id),
    closedIds: closedRows.map((row) => row.id)
  }
}

async function runOnce() {
  try {
    const result = await updatePollStatuses()

    if (result.opened > 0 || result.closed > 0) {
      console.log(`Polls updated: ${result.opened} opened, ${result.closed} closed`)

      for (const pollId of [...result.openedIds, ...result.closedIds]) {
        publishPollUpdate(pollId)
      }
    }
  } catch (error) {
    // A database hiccup must never crash the server. The next run tries again.
    console.error('Poll status job failed:', error.message)
  }
}

// Runs once at start (polls that expired while the server was off are closed at once), then every minute.
// noOverlap: a slow run is never started twice at the same time.
export function startPollCloser() {
  runOnce()

  return cron.schedule('* * * * *', runOnce, { name: 'poll-status', noOverlap: true })
}