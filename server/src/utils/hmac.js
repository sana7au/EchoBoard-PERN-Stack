import crypto from 'node:crypto'
import config from '../config/env.js'

// HMAC-SHA256 with the secret from the environment file only
function hmac(message) {
  return crypto.createHmac('sha256', config.hmacSecret).update(message).digest('hex')
}

function requireValue(value, label) {
  if (value === undefined || value === null || String(value).length === 0) {
    throw new Error(`${label} is required to create a hash.`)
  }
  return String(value)
}

// author_hash: posts, post_reports, banned_pseudonyms
// Lets the system rate limit and ban a pseudonym without knowing the person.
export function authorHash(userId) {
  return hmac(`author:${requireValue(userId, 'userId')}`)
}

// activity_hash: post_votes, cluster_votes, notifications
// Different from the author hash, so me-too votes cannot be matched to authors.
export function activityHash(userId) {
  return hmac(`activity:${requireValue(userId, 'userId')}`)
}

// voter_hash: poll_votes
// Different for every poll, so votes cannot be tracked across polls.
export function voterHash(pollId, userId) {
  return hmac(`poll:${requireValue(pollId, 'pollId')}:${requireValue(userId, 'userId')}`)
}