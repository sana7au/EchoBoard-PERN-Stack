import { Router } from 'express'
import PDFDocument from 'pdfkit'
import pool from '../db/pool.js'
import config from '../config/env.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { parseAnalyticsFilters, postFilter } from '../utils/analytics.js'

const router = Router()

// Admins only, like the CSV export. The role is read from the database again on every request.
const adminGuards = [requireAuth, requireAdmin]

// ---------------------------------------------------------------
// GET /api/staff/export.pdf?category=&sentiment=&departmentId=&from=&to=   (admin only, FR19)
// A PDF report of the published posts that match the filters: a summary, then a table of the newest posts.
//
// Same privacy rules as the CSV export:
//   - no author, user, hash, email or id anywhere in the file
//   - a post is left out when its department and week hold fewer than MIN_GROUP_SIZE posts (under the same filters)
// At most PDF_MAX_ROWS rows. Use the CSV for everything.
// ---------------------------------------------------------------
const PDF_MAX_ROWS = 500
const FEEDBACK_MAX_CHARS = 220

const COLORS = {
  teal: '#0F766E',
  ink: '#134E4A',
  text: '#1F2D2B',
  muted: '#5B6F6C',
  line: '#E7E1D3',
  vanilla: '#F6E9C9',
  mist: '#E6F6F4',
  positive: '#009E73',
  neutral: '#8C8573',
  negative: '#D55E00'
}

// The built-in PDF fonts only know Latin letters, so anything else becomes a question mark instead of garbage
function clean(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?')
    .trim()
}

function titleCase(text) {
  if (!text) return ''

  const words = String(text).replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function shorten(text, max) {
  return text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text
}

// Table columns. Widths add up to the page width inside the margins (landscape A4: 842 - 2 * 36 = 770).
const COLUMNS = [
  { key: 'posted', header: 'Date', width: 66 },
  { key: 'department', header: 'Department', width: 108 },
  { key: 'category', header: 'Category', width: 58 },
  { key: 'target', header: 'Target', width: 88 },
  { key: 'rating', header: 'Rating', width: 38 },
  { key: 'sentiment', header: 'Sentiment', width: 62 },
  { key: 'issueStatus', header: 'Issue status', width: 70 },
  { key: 'feedback', header: 'Feedback', width: 280 }
]

const MARGIN = 36
const CELL_PAD = 4
const FONT_SIZE = 8

function drawHeaderRow(doc, y) {
  const totalWidth = COLUMNS.reduce((sum, column) => sum + column.width, 0)

  doc.save().rect(MARGIN, y, totalWidth, 20).fill(COLORS.teal).restore()
  doc.font('Helvetica-Bold').fontSize(FONT_SIZE).fillColor('#FFFFFF')

  let x = MARGIN

  for (const column of COLUMNS) {
    doc.text(column.header, x + CELL_PAD, y + 6, { width: column.width - CELL_PAD * 2, lineBreak: false })
    x += column.width
  }

  return y + 20
}

function rowHeight(doc, row) {
  doc.font('Helvetica').fontSize(FONT_SIZE)

  let tallest = 0

  for (const column of COLUMNS) {
    const height = doc.heightOfString(row[column.key], { width: column.width - CELL_PAD * 2 })
    if (height > tallest) tallest = height
  }

  return tallest + CELL_PAD * 2
}

function drawRow(doc, row, y, height, striped) {
  const totalWidth = COLUMNS.reduce((sum, column) => sum + column.width, 0)

  if (striped) {
    doc.save().rect(MARGIN, y, totalWidth, height).fill('#FAF7F0').restore()
  }

  doc.save().moveTo(MARGIN, y + height).lineTo(MARGIN + totalWidth, y + height).lineWidth(0.5).stroke(COLORS.line).restore()

  let x = MARGIN

  for (const column of COLUMNS) {
    let color = COLORS.text
    let font = 'Helvetica'

    // Sentiment is always the word as well as the color
    if (column.key === 'sentiment') {
      color = COLORS[row.sentimentKey] || COLORS.text
      font = 'Helvetica-Bold'
    }

    doc.font(font).fontSize(FONT_SIZE).fillColor(color)
    doc.text(row[column.key], x + CELL_PAD, y + CELL_PAD, { width: column.width - CELL_PAD * 2 })
    x += column.width
  }
}

function drawSummary(doc, summary, y) {
  const boxes = [
    ['Posts in this report', String(summary.total)],
    ['Average sentiment', summary.avgScore === null ? 'n/a' : String(summary.avgScore)],
    ['Positive', String(summary.positive)],
    ['Neutral', String(summary.neutral)],
    ['Negative', String(summary.negative)],
    ['Left out (small groups)', String(summary.hidden)]
  ]

  const gap = 8
  const width = (770 - gap * (boxes.length - 1)) / boxes.length

  boxes.forEach(([label, value], index) => {
    const x = MARGIN + index * (width + gap)

    doc.save().roundedRect(x, y, width, 46, 6).fill(index === 0 ? COLORS.vanilla : COLORS.mist).restore()
    doc.font('Helvetica-Bold').fontSize(16).fillColor(COLORS.ink).text(value, x + 8, y + 8, { width: width - 16, lineBreak: false })
    doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted).text(label, x + 8, y + 30, { width: width - 16, lineBreak: false })
  })

  return y + 46
}

router.get('/export.pdf', adminGuards, async (req, res) => {
  const filters = parseAnalyticsFilters(req.query)
  const post = postFilter(filters, 1)

  const minRef = `$${post.params.length + 1}`
  const limitRef = `$${post.params.length + 2}`

  // One row per matching post, with the size of its department-and-week group next to it (same as the CSV)
  const scope = `
    SELECT p.id, p.created_at, p.department_id, p.building_id, p.cluster_id, p.category, p.target, p.rating,
           p.content, p.sentiment_label, p.sentiment_score,
           COUNT(*) OVER (PARTITION BY p.department_id, date_trunc('week', p.created_at))::int AS cell_posts
    FROM posts p
    WHERE p.status = 'published'${post.clause}`

  const [summaryResult, found, department] = await Promise.all([
    pool.query(
      `WITH scope AS (${scope})
       SELECT COUNT(*) FILTER (WHERE cell_posts >= ${minRef}::int)::int AS total,
              COUNT(*) FILTER (WHERE cell_posts < ${minRef}::int)::int AS hidden,
              ROUND((AVG(sentiment_score) FILTER (WHERE cell_posts >= ${minRef}::int))::numeric, 2)::float AS avg_score,
              COUNT(*) FILTER (WHERE cell_posts >= ${minRef}::int AND sentiment_label = 'positive')::int AS positive,
              COUNT(*) FILTER (WHERE cell_posts >= ${minRef}::int AND sentiment_label = 'neutral')::int AS neutral,
              COUNT(*) FILTER (WHERE cell_posts >= ${minRef}::int AND sentiment_label = 'negative')::int AS negative
       FROM scope`,
      [...post.params, config.minGroupSize]
    ),
    pool.query(
      `WITH scope AS (${scope})
       SELECT to_char(s.created_at, 'YYYY-MM-DD') AS posted,
              d.name AS department, s.category, s.target, s.rating, s.sentiment_label,
              c.status AS issue_status, s.content
       FROM scope s
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN clusters c ON c.id = s.cluster_id
       WHERE s.cell_posts >= ${minRef}::int
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ${limitRef}`,
      [...post.params, config.minGroupSize, PDF_MAX_ROWS + 1]
    ),
    filters.departmentId
      ? pool.query('SELECT name FROM departments WHERE id = $1', [filters.departmentId])
      : Promise.resolve({ rows: [] })
  ])

  const stats = summaryResult.rows[0]
  const truncated = found.rows.length > PDF_MAX_ROWS
  const rows = (truncated ? found.rows.slice(0, PDF_MAX_ROWS) : found.rows).map((row) => ({
    posted: row.posted,
    department: clean(row.department) || 'Not assigned',
    category: titleCase(row.category),
    target: clean(row.target),
    rating: `${row.rating} / 5`,
    sentiment: titleCase(row.sentiment_label),
    sentimentKey: row.sentiment_label,
    issueStatus: titleCase(row.issue_status) || '-',
    feedback: shorten(clean(row.content), FEEDBACK_MAX_CHARS)
  }))

  const stamp = new Date().toISOString().slice(0, 10)

  const filterText = [
    `Department: ${department.rows.length > 0 ? clean(department.rows[0].name) : 'All departments'}`,
    `Category: ${filters.category ? titleCase(filters.category) : 'All categories'}`,
    `Sentiment: ${filters.sentiment ? titleCase(filters.sentiment) : 'Any sentiment'}`,
    `Dates: ${filters.from || 'start'} to ${filters.to || 'today'}`
  ].join('   |   ')

  // Everything above can still fail with a normal JSON error. From here the answer is the file.
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="echoboard-report-${stamp}.pdf"`)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Export-Rows', String(rows.length))
  res.setHeader('X-Export-Hidden', String(stats.hidden))
  res.setHeader('X-Export-Truncated', String(truncated))
  res.setHeader('X-Export-Min-Group', String(config.minGroupSize))
  res.setHeader('X-Export-Limit', String(PDF_MAX_ROWS))

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: 'EchoBoard feedback report', Author: 'EchoBoard', Subject: 'Anonymous campus feedback report' }
  })

  doc.pipe(res)

  // Title
  doc.font('Helvetica-Bold').fontSize(22).fillColor(COLORS.ink).text('EchoBoard', MARGIN, MARGIN, { continued: true })
  doc.font('Helvetica').fontSize(22).fillColor(COLORS.teal).text('  Feedback report')
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted)
  doc.text(`Generated on ${stamp}. Every post is anonymous: no author, user or hash is included.`, MARGIN, 66)
  doc.text(filterText, MARGIN, 80)

  let y = drawSummary(doc, { ...stats, avgScore: stats.avg_score }, 102) + 14

  if (stats.hidden > 0) {
    doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    doc.text(
      `${stats.hidden} post(s) are left out because their department and week have fewer than ${config.minGroupSize} posts.`,
      MARGIN,
      y
    )
    y += 14
  }

  if (truncated) {
    doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    doc.text(`Only the newest ${PDF_MAX_ROWS} posts are listed. Export the CSV to get all of them.`, MARGIN, y)
    y += 14
  }

  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
  doc.text(`Long feedback is shortened to ${FEEDBACK_MAX_CHARS} characters. The CSV has the full text.`, MARGIN, y)
  y += 16

  if (rows.length === 0) {
    doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.ink).text('No post matches these filters.', MARGIN, y + 10)
  } else {
    const bottom = doc.page.height - MARGIN - 18

    y = drawHeaderRow(doc, y)

    rows.forEach((row, index) => {
      const height = rowHeight(doc, row)

      if (y + height > bottom) {
        doc.addPage()
        y = drawHeaderRow(doc, MARGIN)
      }

      drawRow(doc, row, y, height, index % 2 === 1)
      y += height
    })
  }

  // Page numbers (written inside the bottom margin, so the margin is lowered for a moment)
  const range = doc.bufferedPageRange()

  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index)

    const savedBottom = doc.page.margins.bottom
    doc.page.margins.bottom = 0

    doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    doc.text(`EchoBoard feedback report   |   Page ${index + 1} of ${range.count}`, MARGIN, doc.page.height - 26, {
      width: 770,
      align: 'center',
      lineBreak: false
    })

    doc.page.margins.bottom = savedBottom
  }

  doc.end()
})

export default router