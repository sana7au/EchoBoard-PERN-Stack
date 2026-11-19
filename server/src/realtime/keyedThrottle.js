// "At most one send per key per interval, and the latest data is never lost."
//
// trigger(key) is called every time something changes (for example after every vote).
//   - If the key has been quiet for a full interval, it sends at once.
//   - If it sent less than an interval ago, one send is scheduled for the end of the interval.
//   - Calls while a send is already scheduled do nothing, because send(key) reads fresh data when it runs,
//     so that one send already covers every change made in the meantime.
//   - A call that arrives while a send is running marks the key as "changed again", and one more send follows
//     after the interval (the running send may have read its data just before this change).
// The interval is measured from the moment the previous send FINISHED, so two updates are never closer than
// the interval, even when one database read is slower than another.
// A burst of 500 votes in one second therefore costs two sends, not 500.
export function createKeyedThrottle(send, intervalMs = 1000) {
  const states = new Map() // key -> { last, timer, running, changedAgain }

  function prune() {
    const cutoff = Date.now() - 60 * 1000

    for (const [key, state] of states) {
      if (!state.timer && !state.running && state.last < cutoff) {
        states.delete(key)
      }
    }
  }

  function schedule(key, state) {
    const wait = state.last + intervalMs - Date.now()

    if (wait <= 0) {
      fire(key, state)
      return
    }

    state.timer = setTimeout(() => {
      state.timer = null
      fire(key, state)
    }, wait)

    // A waiting timer must not keep the process alive
    if (typeof state.timer.unref === 'function') state.timer.unref()
  }

  function fire(key, state) {
    state.running = true

    // A failed send must never crash the server
    Promise.resolve()
      .then(() => send(key))
      .catch((error) => console.error('Throttled send failed:', error.message))
      .finally(() => {
        state.running = false
        state.last = Date.now()

        if (state.changedAgain) {
          state.changedAgain = false
          schedule(key, state)
        }

        if (states.size > 500) prune()
      })
  }

  return function trigger(key) {
    let state = states.get(key)

    if (!state) {
      state = { last: 0, timer: null, running: false, changedAgain: false }
      states.set(key, state)
    }

    if (state.timer) return

    if (state.running) {
      state.changedAgain = true
      return
    }

    schedule(key, state)
  }
}