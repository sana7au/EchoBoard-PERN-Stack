import { Router } from 'express'
import { Op, fn, col } from 'sequelize'
import {
  Building,
  Cluster,
  ClusterVote,
  Poll,
  PollOption,
  PollVote,
  PollVoteOption,
  Post,
  PostVote
} from '../db/models.js'
import { checkNotBanned, requireAuth, requireStudent } from '../middleware/auth.js'
import { voterHash } from '../utils/hmac.js'
import { effectiveStatus } from '../utils/pollResults.js'

const router = Router()

// Students and staff only. checkNotBanned also sets req.authorHash and req.activityHash (never sent to the client).
const guards = [requireAuth, requireStudent, checkNotBanned]

const LIST_LIMIT = 30
const SNIPPET_LENGTH = 160

// ---------------------------------------------------------------
// The poll votes of one person. The per-poll voter hash is different for every poll, so it is worked out for each
// recent poll and only hashes are looked up in the database. Returns { total, items }.
// ---------------------------------------------------------------
async function loadPollVotes(userId) {
  const polls = await Poll.findAll({
    attributes: ['id'],
    order: [['created_at', 'DESC']],
    limit: 1000,
    raw: true
  })

  if (polls.length === 0) return { total: 0, items: [] }

  const where = {
    [Op.or]: polls.map((poll) => ({ poll_id: poll.id, voter_hash: voterHash(poll.id, userId) }))
  }

  const [total, votes] = await Promise.all([
    PollVote.count({ where }),
    PollVote.findAll({
      attributes: ['id', 'poll_id', 'created_at'],
      where,
      order: [['created_at', 'DESC']],
      limit: LIST_LIMIT,
      raw: true
    })
  ])

  if (votes.length === 0) return { total, items: [] }

  const [pollRows, chosen] = await Promise.all([
    Poll.findAll({
      attributes: ['id', 'question', 'status', 'opens_at', 'closes_at'],
      where: { id: { [Op.in]: votes.map((vote) => vote.poll_id) } },
      raw: true
    }),
    PollVoteOption.findAll({
      attributes: ['vote_id'],
      where: { vote_id: { [Op.in]: votes.map((vote) => vote.id) } },
      include: [{ model: PollOption, as: 'option', attributes: ['option_text', 'position'], required: true }],
      raw: true,
      nest: true
    })
  ])

  const pollById = new Map(pollRows.map((poll) => [poll.id, poll]))

  const items = votes.map((vote) => {
    const poll = pollById.get(vote.poll_id)

    return {
      id: poll.id,
      question: poll.question,
      effective_status: effectiveStatus(poll),
      closes_at: poll.closes_at,
      voted_at: vote.created_at,
      chosen: chosen
        .filter((entry) => entry.vote_id === vote.id)
        .sort((a, b) => a.option.position - b.option.position)
        .map((entry) => entry.option.option_text)
    }
  })

  return { total, items }
}

// ---------------------------------------------------------------
// GET /api/me/activity
// The signed-in person's own footprint: posts, me-toos, supported issues and poll votes.
// Nothing here is stored under a user id. Each list is found by the person's own hashes, which are worked
// out on the server from the token, so this answers only the person who asks and nobody else.
// ---------------------------------------------------------------
router.get('/activity', guards, async (req, res) => {
  const meTooWhere = { activity_hash: req.activityHash }
  const publishedPost = [{ model: Post, as: 'post', attributes: [], required: true, where: { status: 'published' } }]

  const [postStats, recentPosts, meTooTotal, meToos, supportTotal, issueSupports, pollVotes] = await Promise.all([
    Post.findAll({
      attributes: ['status', [fn('COUNT', col('id')), 'total']],
      where: { author_hash: req.authorHash },
      group: ['status'],
      raw: true
    }),

    Post.findAll({
      attributes: ['id', 'category', 'target', 'status', 'sentiment_label', 'created_at', 'upvote_count'],
      where: { author_hash: req.authorHash, status: { [Op.ne]: 'deleted' } },
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: 5,
      raw: true
    }),

    PostVote.count({ where: meTooWhere, include: publishedPost }),

    PostVote.findAll({
      attributes: ['created_at'],
      where: meTooWhere,
      include: [
        {
          model: Post,
          as: 'post',
          attributes: ['id', 'category', 'target', 'sentiment_label', 'content'],
          required: true,
          where: { status: 'published' }
        }
      ],
      order: [['created_at', 'DESC']],
      limit: LIST_LIMIT
    }),

    ClusterVote.count({ where: meTooWhere }),

    ClusterVote.findAll({
      attributes: ['created_at'],
      where: meTooWhere,
      include: [
        {
          model: Cluster,
          as: 'cluster',
          attributes: ['id', 'title', 'status', 'category', 'target'],
          required: true,
          include: [{ model: Building, as: 'building', attributes: ['name'], required: false }]
        }
      ],
      order: [['created_at', 'DESC']],
      limit: LIST_LIMIT
    }),

    loadPollVotes(req.user.id)
  ])

  const stats = { published: 0, held: 0, rejected: 0 }
  for (const row of postStats) if (row.status in stats) stats[row.status] = Number(row.total)

  return res.json({
    summary: {
      posts: stats.published + stats.held + stats.rejected,
      livePosts: stats.published,
      heldPosts: stats.held,
      meToos: meTooTotal,
      issueSupports: supportTotal,
      pollVotes: pollVotes.total
    },
    recentPosts: recentPosts.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      status: row.status,
      sentiment: row.sentiment_label,
      upvotes: row.upvote_count,
      createdAt: row.created_at
    })),
    meToos: meToos
      .map((instance) => instance.get({ plain: true }))
      .map((row) => ({
        id: row.post.id,
        category: row.post.category,
        target: row.post.target,
        sentiment: row.post.sentiment_label,
        snippet: row.post.content.slice(0, SNIPPET_LENGTH),
        createdAt: row.created_at
      })),
    issueSupports: issueSupports
      .map((instance) => instance.get({ plain: true }))
      .map((row) => ({
        id: row.cluster.id,
        title: row.cluster.title,
        status: row.cluster.status,
        category: row.cluster.category,
        target: row.cluster.target,
        buildingName: row.cluster.building ? row.cluster.building.name : null,
        createdAt: row.created_at
      })),
    pollVotes: pollVotes.items.map((row) => ({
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