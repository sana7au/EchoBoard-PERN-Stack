import { fn, col } from 'sequelize'
import { Building, Cluster, Department, Post } from '../db/models.js'
import config from '../config/env.js'
import { postWhere } from './analytics.js'
import { weekKeyOf } from './weeks.js'

// The posts of an export (CSV and PDF), worked out once so both files follow the same privacy rule:
// a post is left out when its department and week hold fewer than MIN_GROUP_SIZE posts (under the same filters).
// That is the rule the heatmap drawer uses, so an export never shows what the drawer hides.
//
// Returns:
//   hidden     how many posts were left out
//   summary    { total, positive, neutral, negative, avgScore } of the posts that are shown (before the row cap)
//   rows       the shown posts, newest first, at most maxRows + 1 (the extra one tells the caller the cap cut something)
// No author, user, hash or email is read anywhere in this file.

const BATCH = 1000

export async function loadExportScope(filters, maxRows) {
  const where = { status: 'published', ...postWhere(filters) }
  const weekColumn = fn('date_trunc', 'week', col('posts.created_at'))

  // 1. The size of every department-and-week cell, with its sentiment split (one grouped query)
  const grouped = await Post.findAll({
    attributes: [
      'department_id',
      [weekColumn, 'week_start'],
      'sentiment_label',
      [fn('COUNT', col('posts.id')), 'total'],
      [fn('SUM', col('posts.sentiment_score')), 'score_sum']
    ],
    where,
    group: ['department_id', weekColumn, 'sentiment_label'],
    raw: true
  })

  const cells = new Map()

  for (const row of grouped) {
    const key = `${row.department_id || 'none'}|${weekKeyOf(row.week_start)}`
    if (!cells.has(key)) cells.set(key, { posts: 0, positive: 0, neutral: 0, negative: 0, sum: 0 })

    const cell = cells.get(key)
    const total = Number(row.total)

    cell.posts += total
    cell[row.sentiment_label] += total
    cell.sum += Number(row.score_sum)
  }

  const shown = new Set()
  const summary = { total: 0, positive: 0, neutral: 0, negative: 0, avgScore: null }
  let hidden = 0
  let sum = 0

  for (const [key, cell] of cells) {
    if (cell.posts >= config.minGroupSize) {
      shown.add(key)
      summary.total += cell.posts
      summary.positive += cell.positive
      summary.neutral += cell.neutral
      summary.negative += cell.negative
      sum += cell.sum
    } else {
      hidden += cell.posts
    }
  }

  if (summary.total > 0) summary.avgScore = Math.round((sum / summary.total) * 100) / 100

  // 2. The newest posts that are allowed to show, read in batches until there are enough
  const rows = []

  for (let offset = 0; rows.length <= maxRows; offset += BATCH) {
    const batch = await Post.findAll({
      attributes: [
        'id', 'created_at', 'department_id', 'category', 'target', 'rating', 'content',
        'sentiment_label', 'sentiment_score', 'floor', 'room', 'upvote_count'
      ],
      where,
      include: [
        { model: Building, as: 'building', attributes: ['name'], required: false },
        { model: Department, as: 'department', attributes: ['name'], required: false },
        { model: Cluster, as: 'cluster', attributes: ['title', 'status'], required: false }
      ],
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: BATCH,
      offset
    })

    for (const instance of batch) {
      const row = instance.get({ plain: true })

      if (shown.has(`${row.department_id || 'none'}|${weekKeyOf(row.created_at)}`)) {
        rows.push(row)
        if (rows.length > maxRows) break
      }
    }

    if (batch.length < BATCH) break
  }

  return { hidden, summary, rows }
}