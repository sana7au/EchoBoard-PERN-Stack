import { io } from 'socket.io-client'

// Socket helper for live poll results (FR25).
//
// One shared connection for the whole app. A page subscribes to a poll and gets the results at once
// and then again whenever they change (the server sends at most one update per poll per second).
// The connection opens when the first poll is watched and closes a few seconds after the last one is left.
// After a dropped connection it joins the rooms again, and the answer to that join is the fresh results,
// so nothing that was missed during the gap is lost.
//
// Results are public, so no login is needed and nothing sent here says who voted.

// Empty means "the same address as the page" (Vite forwards /socket.io to the server in development).
// For a separate API host (H41) set VITE_SOCKET_URL, for example https://your-api.onrender.com
const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '') || undefined
const IDLE_DISCONNECT_MS = 3000

let socket = null
let connected = false
let idleTimer = null

const rooms = new Map() // pollId -> { handlers: Set<{ onResults, onError }>, last: results | null }
const connectionListeners = new Set()

function setConnected(value) {
  if (connected === value) return

  connected = value
  connectionListeners.forEach((listener) => listener(value))
}

// Asks the server to put this connection in the room of one poll. The answer carries the current results.
function joinRoom(pollId) {
  socket.emit('poll:join', pollId, (answer) => {
    const room = rooms.get(pollId)
    if (!room) return

    if (answer && answer.ok) {
      room.last = answer.results
      room.handlers.forEach((handler) => handler.onResults && handler.onResults(answer.results))
      return
    }

    const error = (answer && answer.error) || { code: 'SERVER_ERROR', message: 'Could not follow this poll.' }
    room.handlers.forEach((handler) => handler.onError && handler.onError(error))
  })
}

function getSocket() {
  if (socket) return socket

  socket = io(SOCKET_URL, {
    path: '/socket.io',
    autoConnect: false,
    reconnectionDelayMax: 5000
  })

  // Runs on the first connection and after every reconnection (rooms are lost when a connection drops)
  socket.on('connect', () => {
    setConnected(true)
    for (const pollId of rooms.keys()) joinRoom(pollId)
  })

  socket.on('disconnect', () => setConnected(false))
  socket.on('connect_error', () => setConnected(false))

  socket.on('poll:update', (message) => {
    const results = message && message.results
    const room = results && rooms.get(results.pollId)
    if (!room) return

    room.last = results
    room.handlers.forEach((handler) => handler.onResults && handler.onResults(results))
  })

  return socket
}

/**
 * Follow one poll. handlers: { onResults(results), onError({ code, message }) }.
 * Returns an unsubscribe function.
 */
export function subscribeToPoll(pollId, handlers = {}) {
  clearTimeout(idleTimer)

  const live = getSocket()

  let room = rooms.get(pollId)
  const isNewRoom = !room

  if (isNewRoom) {
    room = { handlers: new Set(), last: null }
    rooms.set(pollId, room)
  }

  room.handlers.add(handlers)

  // A second page watching the same poll gets the latest results straight away
  if (!isNewRoom && room.last && handlers.onResults) {
    const latest = room.last
    queueMicrotask(() => {
      if (room.handlers.has(handlers)) handlers.onResults(latest)
    })
  }

  if (!live.connected) {
    // The rooms are joined in the "connect" handler
    live.connect()
  } else if (isNewRoom) {
    joinRoom(pollId)
  }

  return function unsubscribe() {
    const current = rooms.get(pollId)
    if (!current) return

    current.handlers.delete(handlers)
    if (current.handlers.size > 0) return

    rooms.delete(pollId)
    if (socket && socket.connected) socket.emit('poll:leave', pollId)

    // Nobody is watching any poll: close the connection after a short pause (a quick page change reuses it)
    if (rooms.size === 0) {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        if (rooms.size === 0 && socket) socket.disconnect()
      }, IDLE_DISCONNECT_MS)
    }
  }
}

export function isConnected() {
  return connected
}

// Tells you when the connection goes up or down. Returns an unsubscribe function.
export function onConnectionChange(listener) {
  connectionListeners.add(listener)
  return () => connectionListeners.delete(listener)
}