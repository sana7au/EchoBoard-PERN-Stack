// Remembers, in this browser only, which accounts have already seen (and closed) the getting-started guide.
// Nothing is sent to the server. If storage is blocked the guide simply shows again next time.

const keyFor = (userId) => `echoboard_guide_seen_${userId}`

export function guideSeen(userId) {
  try {
    return localStorage.getItem(keyFor(userId)) === '1'
  } catch {
    return false
  }
}

export function markGuideSeen(userId) {
  try {
    localStorage.setItem(keyFor(userId), '1')
  } catch {
    // storage blocked: the guide shows again next time
  }
}

export function resetGuide(userId) {
  try {
    localStorage.removeItem(keyFor(userId))
  } catch {
    // nothing to reset
  }
}