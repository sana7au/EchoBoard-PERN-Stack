import { Op, fn, col, where as sqlWhere } from 'sequelize'
import sequelize from '../db/sequelize.js'
import { Post, Cluster, ClusterStatusHistory } from '../db/models.js'
import config from '../config/env.js'
import { withLock } from './mutex.js'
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
//
// Every function that writes takes the Sequelize transaction as its first argument (or undefined for none).

const WINDOW_DAYS = 30
const MAX_CANDIDATE_CLUSTERS = 30
const MAX_POSTS_PER_CLUSTER = 20
const MAX_UNCLUSTERED_CANDIDATES = 50

// A resolved issue is closed, so new posts never join it
const ACTIVE_STATUSES = ['open', 'acknowledged', 'in_progress']

const round3 = (value) => Math.round(value * 1000) / 1000
const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000)

// "same building, or same target (ignoring capital letters)"
function samePlace(buildingId, target, targetColumn = 'target') {
  const conditions = [sqlWhere(fn('LOWER', col(targetColumn)), String(target).toLowerCase())]
  if (buildingId) conditions.unshift({ building_id: buildingId })
  return { [Op.or]: conditions }
}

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

// Recalculates the numbers of one issue from its published posts: count, average sentiment, first and last report.
// Exported because merge and split (H26) need the same thing.
export async function refreshClusterStats(transaction, clusterId) {
  const stats = await Post.findOne({
    attributes: [
      [fn('COUNT', col('id')), 'total'],
      [fn('AVG', col('sentiment_score')), 'average'],
      [fn('MIN', col('created_at')), 'first_reported'],
      [fn('MAX', col('created_at')), 'last_reported']
    ],
    where: { cluster_id: clusterId, status: 'published' },
    raw: true,
    transaction
  })

  const values = {
    report_count: Number(stats.total),
    avg_sentiment: stats.average === null ? 0 : Number(stats.average),
    updated_at: new Date()
  }

  // With no published post left the old dates stay as they were
  if (stats.first_reported) values.first_reported_at = stats.first_reported
  if (stats.last_reported) values.last_reported_at = stats.last_reported

  await Cluster.update(values, { where: { id: clusterId }, transaction })
}

// Recalculates the issues that the given posts belong to. Used when a post is edited, deleted, rejected or moved,
// so the stored numbers of an issue never drift away from its posts.
export async function refreshClustersOfPosts(transaction, postIds) {
  if (!Array.isArray(postIds) || postIds.length === 0) return

  const found = await Post.findAll({
    attributes: ['cluster_id'],
    where: { id: { [Op.in]: postIds }, cluster_id: { [Op.ne]: null } },
    group: ['cluster_id'],
    raw: true,
    transaction
  })

  for (const row of found) {
    await refreshClusterStats(transaction, row.cluster_id)
  }
}

async function markChecked(transaction, postId) {
  await Post.update({ cluster_checked_at: new Date() }, { where: { id: postId }, transaction })
}

// The work itself. transaction is open and the clustering lock is already held.
async function cluster(transaction, postId) {
  const post = await Post.findByPk(postId, {
    attributes: ['id', 'status', 'cluster_id', 'target', 'category', 'content', 'building_id', 'department_id', 'created_at'],
    raw: true,
    transaction
  })

  if (!post) return { outcome: 'skipped', reason: 'post not found' }
  if (post.status !== 'published') return { outcome: 'skipped', reason: 'post is not published' }
  if (post.cluster_id) return { outcome: 'skipped', reason: 'post is already in an issue' }

  const threshold = config.clusterThreshold

  // ---- 1. Join an existing issue ----
  const candidates = await Cluster.findAll({
    attributes: ['id'],
    where: {
      status: { [Op.in]: ACTIVE_STATUSES },
      updated_at: { [Op.gt]: daysAgo(WINDOW_DAYS) },
      ...samePlace(post.building_id, post.target)
    },
    order: [['updated_at', 'DESC']],
    limit: MAX_CANDIDATE_CLUSTERS,
    raw: true,
    transaction
  })

  if (candidates.length > 0) {
    // The newest posts of every candidate issue
    const posts = await Post.findAll({
      attributes: ['cluster_id', 'id', 'content'],
      where: { cluster_id: { [Op.in]: candidates.map((row) => row.id) }, status: 'published' },
      order: [['created_at', 'DESC']],
      raw: true,
      transaction
    })

    const seen = new Map()
    const members = posts.filter((row) => {
      const count = seen.get(row.cluster_id) || 0
      seen.set(row.cluster_id, count + 1)
      return count < MAX_POSTS_PER_CLUSTER
    })

    const best = bestMatch(post.content, members)

    if (best && best.similarity >= threshold) {
      await Post.update(
        { cluster_id: best.row.cluster_id, cluster_checked_at: new Date() },
        { where: { id: post.id }, transaction }
      )
      await refreshClusterStats(transaction, best.row.cluster_id)

      return { outcome: 'joined', clusterId: best.row.cluster_id, similarity: round3(best.similarity) }
    }
  }

  // ---- 2. Start a new issue with a similar unclustered post ----
  const singles = await Post.findAll({
    attributes: ['id', 'content', 'target', 'category', 'building_id', 'department_id', 'created_at'],
    where: {
      status: 'published',
      cluster_id: null,
      id: { [Op.ne]: post.id },
      created_at: { [Op.gt]: daysAgo(WINDOW_DAYS) },
      ...samePlace(post.building_id, post.target)
    },
    order: [['created_at', 'DESC']],
    limit: MAX_UNCLUSTERED_CANDIDATES,
    raw: true,
    transaction
  })

  const match = bestMatch(post.content, singles)

  if (match && match.similarity >= threshold) {
    const other = match.row

    // The issue takes its target, category, building and department from the earlier post
    const first = other.created_at <= post.created_at ? other : post
    const second = first === post ? other : post

    const keywords = topKeywords([post.content, other.content], { exclude: [first.target], limit: 3 })

    const created = await Cluster.create(
      {
        title: makeTitle(first.target, keywords),
        category: first.category,
        target: first.target,
        status: 'open',
        department_id: first.department_id || second.department_id || null,
        building_id: first.building_id || second.building_id || null,
        first_reported_at: first.created_at,
        last_reported_at: first.created_at
      },
      { transaction }
    )

    await Post.update(
      { cluster_id: created.id, cluster_checked_at: new Date() },
      { where: { id: { [Op.in]: [post.id, other.id] } }, transaction }
    )

    // The first row of the accountability timeline (old_status is NULL, nobody changed it)
    await ClusterStatusHistory.create(
      { cluster_id: created.id, old_status: null, new_status: 'open', note: 'Issue created from similar reports' },
      { transaction }
    )

    await refreshClusterStats(transaction, created.id)

    return { outcome: 'created', clusterId: created.id, similarity: round3(match.similarity) }
  }

  // ---- 3. No match. The post waits. A later similar post will find it in step 2. ----
  await markChecked(transaction, post.id)

  return { outcome: 'unclustered', similarity: match ? round3(match.similarity) : null }
}

/**
 * Groups one post into an issue. Returns { outcome, clusterId?, similarity?, reason? } with outcome
 * 'joined', 'created', 'unclustered' or 'skipped'. It THROWS on a real problem, so use clusterPostSafe in routes.
 *
 * One transaction under one lock for the whole clustering engine: two posts saved at the same moment are handled
 * one after the other, so they cannot create two copies of the same issue. Merge and split use the same lock.
 */
export async function clusterPost(postId) {
  // A test flag, like FORCE_SENTIMENT_FAIL: it proves that a broken clustering step cannot block posting
  if (process.env.FORCE_CLUSTER_FAIL === 'true') {
    throw new Error('Forced clustering failure (test flag)')
  }

  return withLock('cluster-engine', () => sequelize.transaction((transaction) => cluster(transaction, postId)))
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