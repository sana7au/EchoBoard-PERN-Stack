import { Router } from 'express'
import pool from '../db/pool.js'
import { checkNotBanned, requireAuth, requireStudent } from '../middleware/auth.js'
import { voterHash } from '../utils/hmac.js'
import { EFFECTIVE_STATUS } from '../utils/pollResults.js'

const router = Router()

// Students and staff only. checkNotBanned also sets req.authorHash and req.activityHash (never sent to the client).
const guards = [requireAuth, requireStudent, checkNotBanned]

const LIST_LIMIT = 30

// ---------------------------------------------------------------
// GET /api/me/activity
// The signed-in person's own footprint: posts, me-toos, supported issues and poll votes.
// Nothing here is stored under a user id. Each list is found by the person's own hashes, which are worked
// out on the server from the token, so this answers only the person who asks and nobody else.
// ---------------------------------------------------------------
router.get('/activity', guards, async (req, res) => {
  // The per-poll voter hash is different for every poll, so it is worked out for each recent poll
  const polls = await pool.query('SELECT id FROM polls ORDER BY created_at DESC LIMIT 1000')
  const pollIds = polls.rows.map((row) => row.id)
  const hashes = pollIds.map((pollId) => voterHash(pollId, req.user.id))

  const [postStats, recentPosts, meToos, issueSupports, pollVotes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'published')::int AS live,
              COUNT(*) FILTER (WHERE status = 'held')::int AS held,
              COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected
       FROM posts
       WHERE author_hash = $1`,
      [req.authorHash]
    ),

    pool.query(
      `SELECT p.id, p.category, p.target, p.status, p.sentiment_label, p.created_at,
              (SELECT COUNT(*)::int FROM post_votes v WHERE v.post_id = p.id) AS upvotes
       FROM posts p
       WHERE p.author_hash = $1 AND p.status <> 'deleted'
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 5`,
      [req.authorHash]
    ),

    pool.query(
      `SELECT p.id, p.category, p.target, p.sentiment_label, LEFT(p.content, 160) AS snippet,
              pv.created_at, COUNT(*) OVER()::int AS total
       FROM post_votes pv
       JOIN posts p ON p.id = pv.post_id
       WHERE pv.activity_hash = $1 AND p.status = 'published'
       ORDER BY pv.created_at DESC
       LIMIT ${LIST_LIMIT}`,
      [req.activityHash]
    ),

    pool.query(
      `SELECT c.id, c.title, c.status, c.category, c.target, b.name AS building_name,
              cv.created_at, COUNT(*) OVER()::int AS total
       FROM cluster_votes cv
       JOIN clusters c ON c.id = cv.cluster_id
       LEFT JOIN buildings b ON b.id = c.building_id
       WHERE cv.activity_hash = $1
       ORDER BY cv.created_at DESC
       LIMIT ${LIST_LIMIT}`,
      [req.activityHash]
    ),

    pollIds.length === 0
      ? Promise.resolve({ rows: [] })
      : pool.query(
          `SELECT p.id, p.question, ${EFFECTIVE_STATUS} AS effective_status, p.closes_at,
                  pv.created_at AS voted_at,
                  COALESCE(array_agg(o.option_text ORDER BY o.position) FILTER (WHERE o.id IS NOT NULL), '{}') AS chosen,
                  COUNT(*) OVER()::int AS total
           FROM unnest($1::uuid[], $2::text[]) AS t(poll_id, voter_hash)
           JOIN poll_votes pv ON pv.poll_id = t.poll_id AND pv.voter_hash = t.voter_hash
           JOIN polls p ON p.id = pv.poll_id
           LEFT JOIN poll_vote_options vo ON vo.vote_id = pv.id
           LEFT JOIN poll_options o ON o.id = vo.option_id
           GROUP BY p.id, pv.created_at
           ORDER BY pv.created_at DESC
           LIMIT ${LIST_LIMIT}`,
          [pollIds, hashes]
        )
  ])

  const stats = postStats.rows[0]
  const totalOf = (result) => (result.rows.length > 0 ? result.rows[0].total : 0)

  return res.json({
    summary: {
      posts: stats.live + stats.held + stats.rejected,
      livePosts: stats.live,
      heldPosts: stats.held,
      meToos: totalOf(meToos),
      issueSupports: totalOf(issueSupports),
      pollVotes: totalOf(pollVotes)
    },
    recentPosts: recentPosts.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      status: row.status,
      sentiment: row.sentiment_label,
      upvotes: row.upvotes,
      createdAt: row.created_at
    })),
    meToos: meToos.rows.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      sentiment: row.sentiment_label,
      snippet: row.snippet,
      createdAt: row.created_at
    })),
    issueSupports: issueSupports.rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      category: row.category,
      target: row.target,
      buildingName: row.building_name,
      createdAt: row.created_at
    })),
    pollVotes: pollVotes.rows.map((row) => ({
      id: row.id,
      question: row.question,
      status: row.effective_status,
      closesAt: row.closes_at,
      chosen: row.chosen,
      votedAt: row.voted_at
    }))
  })
})

export default router