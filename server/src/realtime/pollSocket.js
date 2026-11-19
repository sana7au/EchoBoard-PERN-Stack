import { Server } from 'socket.io'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { loadResults } from '../utils/pollResults.js'
import { createKeyedThrottle } from './keyedThrottle.js'

// Live poll results (FR25).
//
//   client -> server   poll:join   (pollId, ack)   join the room of one poll. The answer is the current results.
//   client -> server   poll:leave  (pollId)         leave the room
//   server -> client   poll:update { results }      new results, at most once per second per poll
//
// Results are public, so a socket needs no login and carries no identity. Nothing sent here says who voted.
// A poll that hides its results sends no update while it is open and answers a join with visible: false.

const UPDATE_INTERVAL_MS = 1000
const MAX_ROOMS_PER_SOCKET = 10
const MAX_JOINS_PER_WINDOW = 20
const JOIN_WINDOW_MS = 10 * 1000

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const roomName = (pollId) => `poll:${pollId}`

let io = null

// Reads the results again when it runs, so the update always has the newest votes in it.
async function sendUpdate(pollId) {
  if (!io) return

  const room = roomName(pollId)
  const members = io.sockets.adapter.rooms.get(room)

  // Nobody is watching this poll: no need to ask the database
  if (!members || members.size === 0) return

  const results = await loadResults(pool, pollId)

  // A hidden poll says nothing while it is open
  if (!results.visible) return

  io.to(room).emit('poll:update', { results })
}

const throttledSend = createKeyedThrottle(sendUpdate, UPDATE_INTERVAL_MS)

// Called after a vote and when the cron job opens or closes a poll. Safe to call when sockets are off.
export function publishPollUpdate(pollId) {
  if (io) throttledSend(pollId)
}

function errorAnswer(error) {
  if (error instanceof AppError) {
    return { ok: false, error: { code: error.code, message: error.message } }
  }

  console.error('Poll socket error:', error.message)
  return { ok: false, error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } }
}

export function attachPollSocket(httpServer) {
  io = new Server(httpServer, {
    // The same origin whitelist as the REST API
    cors: { origin: config.clientOrigins, methods: ['GET', 'POST'] },
    allowRequest(req, callback) {
      const origin = req.headers.origin
      callback(null, !origin || config.clientOrigins.includes(origin))
    },
    maxHttpBufferSize: 10 * 1000,
    serveClient: false
  })

  io.on('connection', (socket) => {
    const joinTimes = []

    socket.on('poll:join', async (pollId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {}

      try {
        if (typeof pollId !== 'string' || !UUID_PATTERN.test(pollId)) {
          return reply({ ok: false, error: { code: 'NOT_FOUND', message: 'Poll not found.' } })
        }

        // A little flood protection: a few joins per socket per 10 seconds
        const now = Date.now()
        while (joinTimes.length > 0 && joinTimes[0] < now - JOIN_WINDOW_MS) joinTimes.shift()

        if (joinTimes.length >= MAX_JOINS_PER_WINDOW) {
          return reply({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } })
        }

        joinTimes.push(now)

        const room = roomName(pollId)
        const watching = [...socket.rooms].filter((name) => name.startsWith('poll:')).length

        if (!socket.rooms.has(room) && watching >= MAX_ROOMS_PER_SOCKET) {
          return reply({
            ok: false,
            error: { code: 'TOO_MANY_POLLS', message: `You can follow up to ${MAX_ROOMS_PER_SOCKET} polls at once.` }
          })
        }

        // Throws NOT_FOUND for a poll that does not exist
        const results = await loadResults(pool, pollId)

        socket.join(room)
        return reply({ ok: true, results })
      } catch (error) {
        return reply(errorAnswer(error))
      }
    })

    socket.on('poll:leave', (pollId) => {
      if (typeof pollId === 'string' && UUID_PATTERN.test(pollId)) {
        socket.leave(roomName(pollId))
      }
    })
  })

  return io
}