import pool from '../db/pool.js'
import config from '../config/env.js'
import { makeTitle, tfidfSimilarities, topKeywords } from './cluster.js'

// The clustering step (H25, FR10). Called after a post is published.
//
//   1. Candidate issues: active issues of the same building or the same target, updated in the last 30 days.
//      The post is compared with the posts already inside them. The best score at or above CLUSTER_THRESHOLD wins.
//   2. No issue matched: the post is compared with unclustered posts of the same building or target.
//      A similar one makes a NEW issue out of the two posts.
//   3. Otherwise the post stays unclustered (one post alone is not an issue).
//
// Nothing here ever reaches the person who posted: it runs in the background and every failure is caught
// by clusterPostSafe. No author hash is read anywhere in this file.

const WINDOW_DAYS = 30
const MAX_CANDIDATE_CLUSTERS = 30
const MAX_POSTS_PER_CLUSTER = 20
const MAX_UNCLUSTERED_CANDIDATES = 50

// A resolved issue is closed, so new posts never join it
const ACTIVE_STATUSES = ['open', 'acknowledged', 'in_progress']

const round3 = (value) => Math.round(value * 1000) / 1000

// The row most similar to the text, with its score. null when there is nothing to compare with.
function bestMatch(content, rows) {
  if (rows.length === 0) return null

  const similarities = tfidfSimilarities(
    content,
    rows.map((row) => row.content)
  )

  let bestIndex = 0

  for (let index = 1; index < similarities.length; index += 1) {
    if (similarities[index] > similarities[bestIndex]) bestIndex = index
  }

  return { row: rows[bestIndex], similarity: similarities[bestIndex] }
}

// Recalculates the numbers of one issue from its published posts: count, average sentiment, first report.
// Exported because merge and split (H26) need the same thing.
export async function refreshClusterStats(db, clusterId) {
  await db.query(
    `UPDATE clusters c
     SET report_count = s.total,
         avg_sentiment = s.average,
         first_reported_at = COALESCE(s.first_reported, c.first_reported_at),
         updated_at = NOW()
     FROM (
       SELECT COUNT(*)::int AS total,
              COALESCE(AVG(sentiment_score), 0) AS average,
              MIN(created_at) AS first_reported
       FROM posts
       WHERE cluster_id = $1 AND status = 'published'
     ) s
     WHERE c.id = $1`,
    [clusterId]
  )
}

// Recalculates the issues that the given posts belong to. Used when a post is edited, deleted, rejected or moved,
// so the stored numbers of an issue never drift away from its posts.
export async function refreshClustersOfPosts(db, postIds) {
  if (!Array.isArray(postIds) || postIds.length === 0) return

  const found = await db.query(
    'SELECT DISTINCT cluster_id FROM posts WHERE id = ANY($1::uuid[]) AND cluster_id IS NOT NULL',
    [postIds]
  )

  for (const row of found.rows) {
    await refreshClusterStats(db, row.cluster_id)
  }
}

async function markChecked(db, postId) {
  await db.query('UPDATE posts SET cluster_checked_at = NOW() WHERE id = $1', [postId])
}

// The work itself. db is a client inside a transaction that already holds the clustering lock.
async function cluster(db, postId) {
  const found = await db.query(
    `SELECT id, status, cluster_id, target, category, content, building_id, department_id, created_at
     FROM posts
     WHERE id = $1`,
    [postId]
  )

  if (found.rowCount === 0) return { outcome: 'skipped', reason: 'post not found' }

  const post = found.rows[0]

  if (post.status !== 'published') return { outcome: 'skipped', reason: 'post is not published' }
  if (post.cluster_id) return { outcome: 'skipped', reason: 'post is already in an issue' }

  const threshold = config.clusterThreshold

  // ---- 1. Join an existing issue ----
  const candidates = await db.query(
    `SELECT c.id
     FROM clusters c
     WHERE c.status = ANY($1::text[])
       AND c.updated_at > NOW() - ($2::int * INTERVAL '1 day')
       AND (($3::uuid IS NOT NULL AND c.building_id = $3::uuid) OR LOWER(c.target) = LOWER($4))
     ORDER BY c.updated_at DESC
     LIMIT $5`,
    [ACTIVE_STATUSES, WINDOW_DAYS, post.building_id, post.target, MAX_CANDIDATE_CLUSTERS]
  )

  if (candidates.rowCount > 0) {
    // The newest posts of every candidate issue
    const members = await db.query(
      `SELECT t.cluster_id, t.id, t.content
       FROM (
         SELECT p.cluster_id, p.id, p.content,
                ROW_NUMBER() OVER (PARTITION BY p.cluster_id ORDER BY p.created_at DESC) AS position
         FROM posts p
         WHERE p.cluster_id = ANY($1::uuid[]) AND p.status = 'published'
       ) t
       WHERE t.position <= $2`,
      [candidates.rows.map((row) => row.id), MAX_POSTS_PER_CLUSTER]
    )

    const best = bestMatch(post.content, members.rows)

    if (best && best.similarity >= threshold) {
      await db.query('UPDATE posts SET cluster_id = $1, cluster_checked_at = NOW() WHERE id = $2', [
        best.row.cluster_id,
        post.id
      ])
      await refreshClusterStats(db, best.row.cluster_id)

      return { outcome: 'joined', clusterId: best.row.cluster_id, similarity: round3(best.similarity) }
    }
  }

  // ---- 2. Start a new issue with a similar unclustered post ----
  const singles = await db.query(
    `SELECT id, content, target, category, building_id, department_id, created_at
     FROM posts
     WHERE status = 'published'
       AND cluster_id IS NULL
       AND id <> $1
       AND created_at > NOW() - ($2::int * INTERVAL '1 day')
       AND (($3::uuid IS NOT NULL AND building_id = $3::uuid) OR LOWER(target) = LOWER($4))
     ORDER BY created_at DESC
     LIMIT $5`,
    [post.id, WINDOW_DAYS, post.building_id, post.target, MAX_UNCLUSTERED_CANDIDATES]
  )

  const match = bestMatch(post.content, singles.rows)

  if (match && match.similarity >= threshold) {
    const other = match.row

    // The issue takes its target, category, building and department from the earlier post
    const first = other.created_at <= post.created_at ? other : post
    const second = first === post ? other : post

    const keywords = topKeywords([post.content, other.content], { exclude: [first.target], limit: 3 })

    const inserted = await db.query(
      `INSERT INTO clusters (title, category, target, status, department_id, building_id, first_reported_at)
       VALUES ($1, $2, $3, 'open', $4, $5, $6)
       RETURNING id`,
      [
        makeTitle(first.target, keywords),
        first.category,
        first.target,
        first.department_id || second.department_id || null,
        first.building_id || second.building_id || null,
        first.created_at
      ]
    )

    const clusterId = inserted.rows[0].id

    await db.query('UPDATE posts SET cluster_id = $1, cluster_checked_at = NOW() WHERE id = ANY($2::uuid[])', [
      clusterId,
      [post.id, other.id]
    ])

    // The first row of the accountability timeline (old_status is NULL, nobody changed it)
    await db.query(
      `INSERT INTO cluster_status_history (cluster_id, old_status, new_status, note)
       VALUES ($1, NULL, 'open', $2)`,
      [clusterId, 'Issue created from similar reports']
    )

    await refreshClusterStats(db, clusterId)

    return { outcome: 'created', clusterId, similarity: round3(match.similarity) }
  }

  // ---- 3. No match. The post waits. A later similar post will find it in step 2. ----
  await markChecked(db, post.id)

  return { outcome: 'unclustered', similarity: match ? round3(match.similarity) : null }
}

/**
 * Groups one post into an issue. Returns { outcome, clusterId?, similarity?, reason? } with outcome
 * 'joined', 'created', 'unclustered' or 'skipped'. It THROWS on a real problem, so use clusterPostSafe in routes.
 *
 * One transaction with a lock for the whole clustering engine: two posts saved at the same moment are handled
 * one after the other, so they cannot create two copies of the same issue.
 */
export async function clusterPost(postId) {
  // A test flag, like FORCE_SENTIMENT_FAIL: it proves that a broken clustering step cannot block posting
  if (process.env.FORCE_CLUSTER_FAIL === 'true') {
    throw new Error('Forced clustering failure (test flag)')
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['cluster-engine'])

    const result = await cluster(client, postId)

    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

// Never throws. A failure is logged and the post simply stays unclustered, so the retry job picks it up later.
export async function clusterPostSafe(postId) {
  try {
    return await clusterPost(postId)
  } catch (error) {
    console.error(`Clustering failed for post ${postId}, it stays unclustered:`, error.message)
    return { outcome: 'failed' }
  }
}

// Starts clustering in the background and returns at once. The route does not wait for it.
export function queueClustering(postId) {
  setImmediate(() => {
    clusterPostSafe(postId)
  })
}