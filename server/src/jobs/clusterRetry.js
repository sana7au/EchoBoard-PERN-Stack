import cron from 'node-cron'
import pool from '../db/pool.js'
import { clusterPostSafe } from '../utils/clusterPost.js'

// Retries the posts the clustering step never looked at (plan F4: "a job retries unclustered posts every 10 minutes").
// That means: published, in no issue, and cluster_checked_at still NULL. This happens when the step failed,
// when the server was off, or when a post was published before this feature existed.
// A post that WAS checked and has no match is left alone. A later similar post finds it by itself.

const BATCH_SIZE = 100
const WINDOW_DAYS = 30

export async function retryUnchecked() {
  const waiting = await pool.query(
    `SELECT id
     FROM posts
     WHERE status = 'published'
       AND cluster_id IS NULL
       AND cluster_checked_at IS NULL
       AND created_at > NOW() - ($1::int * INTERVAL '1 day')
     ORDER BY created_at ASC
     LIMIT $2`,
    [WINDOW_DAYS, BATCH_SIZE]
  )

  const counts = { checked: 0, joined: 0, created: 0, failed: 0 }

  // One after the other: the clustering step holds a lock anyway
  for (const row of waiting.rows) {
    const result = await clusterPostSafe(row.id)

    counts.checked += 1
    if (result.outcome === 'joined') counts.joined += 1
    if (result.outcome === 'created') counts.created += 1
    if (result.outcome === 'failed') counts.failed += 1
  }

  return counts
}

async function runOnce() {
  try {
    const counts = await retryUnchecked()

    if (counts.joined > 0 || counts.created > 0 || counts.failed > 0) {
      console.log(
        `Cluster retry: ${counts.checked} checked, ${counts.joined} joined an issue, ${counts.created} new issues, ${counts.failed} failed`
      )
    }
  } catch (error) {
    // A database hiccup must never crash the server. The next run tries again.
    console.error('Cluster retry job failed:', error.message)
  }
}

// Runs once at start, then every 10 minutes. noOverlap: a slow run is never started twice at the same time.
export function startClusterRetry() {
  runOnce()

  return cron.schedule('*/10 * * * *', runOnce, { name: 'cluster-retry', noOverlap: true })
}