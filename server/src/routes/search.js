import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { Op } from 'sequelize'
import { Building, Cluster, Poll, Post } from '../db/models.js'
import { AppError } from '../middleware/errors.js'
import { effectiveStatus } from '../utils/pollResults.js'

const router = Router()

const MIN_LENGTH = 2
const MAX_LENGTH = 100
const PER_GROUP = 5
const SNIPPET_LENGTH = 140

// Search is public (visitors can browse everything), so it gets its own limit: 60 searches a minute per IP
const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many searches. Please wait a moment and try again.' }
    })
  }
})

router.use(searchLimiter)

// A search for 50% must not act as a wildcard
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&')
}

// ---------------------------------------------------------------
// GET /api/search?q=library
// One search box for the whole site. Returns up to 5 matches in each group:
//   posts      published feedback only (held, rejected and deleted posts never show). No author, hash or user id.
//   issues     grouped complaints, found by title, target or building name
//   polls      found by question
//   buildings  found by name or code
// Every query goes through the ORM, so the search text is always passed as a safe value.
// ---------------------------------------------------------------
router.get('/', async (req, res) => {
  const text = typeof req.query.q === 'string' ? req.query.q.trim().replace(/\s+/g, ' ') : ''

  if (text.length < MIN_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', `Type at least ${MIN_LENGTH} characters to search.`, { field: 'q' })
  }

  if (text.length > MAX_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', `Search text must be ${MAX_LENGTH} characters or fewer.`, { field: 'q' })
  }

  const like = `%${escapeLike(text)}%`

  // Posts: a match in the target comes first, then a match in the text only (newest first inside each part)
  const findPosts = async () => {
    const columns = ['id', 'category', 'target', 'sentiment_label', 'content', 'created_at']
    const order = [['created_at', 'DESC'], ['id', 'DESC']]

    const byTarget = await Post.findAll({
      attributes: columns,
      where: { status: 'published', target: { [Op.iLike]: like } },
      order,
      limit: PER_GROUP,
      raw: true
    })

    if (byTarget.length >= PER_GROUP) return byTarget

    const byText = await Post.findAll({
      attributes: columns,
      where: { status: 'published', target: { [Op.notILike]: like }, content: { [Op.iLike]: like } },
      order,
      limit: PER_GROUP - byTarget.length,
      raw: true
    })

    return [...byTarget, ...byText]
  }

  const [posts, issues, polls, buildings] = await Promise.all([
    findPosts(),

    Cluster.findAll({
      attributes: ['id', 'title', 'status', 'category'],
      where: {
        [Op.or]: [
          { title: { [Op.iLike]: like } },
          { target: { [Op.iLike]: like } },
          { '$building.name$': { [Op.iLike]: like } }
        ]
      },
      include: [{ model: Building, as: 'building', attributes: ['name'], required: false }],
      order: [['updated_at', 'DESC'], ['id', 'DESC']],
      limit: PER_GROUP
    }),

    Poll.findAll({
      attributes: ['id', 'question', 'status', 'opens_at', 'closes_at'],
      where: { question: { [Op.iLike]: like } },
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: PER_GROUP,
      raw: true
    }),

    Building.findAll({
      attributes: ['id', 'code', 'name'],
      where: { [Op.or]: [{ name: { [Op.iLike]: like } }, { code: { [Op.iLike]: like } }] },
      order: [['name', 'ASC']],
      limit: PER_GROUP,
      raw: true
    })
  ])

  const result = {
    query: text,
    posts: posts.map((row) => ({
      id: row.id,
      category: row.category,
      target: row.target,
      sentiment: row.sentiment_label,
      snippet: row.content.slice(0, SNIPPET_LENGTH),
      createdAt: row.created_at
    })),
    issues: issues.map((instance) => {
      const row = instance.get({ plain: true })

      return {
        id: row.id,
        title: row.title,
        status: row.status,
        category: row.category,
        buildingName: row.building ? row.building.name : null
      }
    }),
    polls: polls.map((row) => ({
      id: row.id,
      question: row.question,
      status: effectiveStatus(row)
    })),
    buildings: buildings.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name
    }))
  }

  return res.json({
    ...result,
    total: result.posts.length + result.issues.length + result.polls.length + result.buildings.length
  })
})

export default router