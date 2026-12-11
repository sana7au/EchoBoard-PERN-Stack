// A tiny in-process lock. Work with the same key runs one after the other, never at the same moment.
// It replaces the PostgreSQL advisory locks the old code used (those needed raw SQL). EchoBoard runs as one
// Node process, so this is enough to stop two requests from racing each other.
const tails = new Map()

export async function withLock(key, work) {
  const previous = tails.get(key) || Promise.resolve()

  let release
  const current = new Promise((resolve) => {
    release = resolve
  })

  const tail = previous.then(() => current)
  tails.set(key, tail)

  await previous

  try {
    return await work()
  } finally {
    release()
    if (tails.get(key) === tail) tails.delete(key)
  }
}