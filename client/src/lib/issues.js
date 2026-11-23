import {
  CircleCheck,
  Clock,
  Eye,
  Layers,
  Megaphone,
  MessageSquareText,
  Minus,
  TrendingDown,
  TrendingUp,
  TriangleAlert
} from 'lucide-react'

// Shared options and helpers for the Issues pages (H29, timeline in H30).

// The four tabs. They are real pages, so the address bar and the Issues menu always agree.
// status and sort are what GET /api/issues understands (see server/src/routes/issues.js).
export const ISSUE_TABS = [
  {
    key: 'all',
    path: '/issues',
    label: 'All issues',
    status: 'all',
    sort: 'recent',
    emptyTitle: 'No issues yet',
    emptyText: 'When similar feedback posts are grouped together, the issue shows up here.'
  },
  {
    key: 'in-progress',
    path: '/issues/in-progress',
    label: 'In progress',
    status: 'in_progress',
    sort: 'recent',
    emptyTitle: 'Nothing is in progress right now',
    emptyText: 'Issues the university is working on show up here.'
  },
  {
    key: 'fixes',
    path: '/issues/fixes',
    label: 'Wall of fixes',
    status: 'resolved',
    // The newest fix first
    sort: 'resolved',
    intro: 'Problems that students reported, the university acknowledged and fixed. Every card shows how long the fix took.',
    emptyTitle: 'No fixes yet',
    emptyText: 'Issues that the university marks as resolved show up here.'
  },
  {
    key: 'top',
    path: '/issues/top',
    label: 'Most supported',
    status: 'active',
    sort: 'supported',
    emptyTitle: 'No unresolved issues',
    emptyText: 'Unresolved issues with the most me-toos show up here.'
  }
]

// The order of the workflow (FR15). The stepper follows it.
export const ISSUE_STATUS_ORDER = ['open', 'acknowledged', 'in_progress', 'resolved']

// Status is always an icon plus a word, never color alone. The colors are the colorblind-safe palette of the plan.
export const ISSUE_STATUS_STYLES = {
  open: { label: 'Open', icon: TriangleAlert, color: '#D55E00', text: '#a84300', tint: '#fbece1' },
  acknowledged: { label: 'Acknowledged', icon: Eye, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  in_progress: { label: 'In progress', icon: Clock, color: '#E69F00', text: '#7a5200', tint: '#fdf3dc' },
  resolved: { label: 'Resolved', icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' }
}

export const STATUS_HINTS = {
  open: 'Waiting for the university to look at this issue.',
  acknowledged: 'The university has seen this issue.',
  in_progress: 'The university is working on this issue.',
  resolved: 'The university marked this issue as resolved.'
}

// Trend: posts in the last 7 days against the 7 days before. Icon and word, never color alone.
export const TREND_STYLES = {
  up: { label: 'Rising', icon: TrendingUp, text: '#a84300' },
  flat: { label: 'Steady', icon: Minus, text: '#5f594b' },
  down: { label: 'Easing', icon: TrendingDown, text: '#00694d' }
}

// The button text of each status change on the admin panel
export const ADMIN_STATUS_ACTIONS = {
  acknowledged: 'Mark acknowledged',
  in_progress: 'Mark in progress',
  resolved: 'Mark resolved',
  open: 'Reopen issue'
}

export const ISSUE_PAGE_SIZE = 12

// 21 Nov 2026
export function formatDay(iso) {
  const date = new Date(iso)

  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

// "under a minute", "45 min", "3 h 20 min", "2 d 3 h". Used for response time, resolution time and the timeline.
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return ''

  const minutes = Math.round(ms / 60000)

  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)

  if (hours < 24) {
    const rest = minutes % 60
    return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`
  }

  const days = Math.floor(hours / 24)
  const restHours = hours % 24

  return restHours > 0 ? `${days} d ${restHours} h` : `${days} d`
}

// ---------------------------------------------------------------
// The accountability timeline (H30)
// ---------------------------------------------------------------
const STATUS_EVENT_TITLES = {
  acknowledged: 'Acknowledged by the university',
  in_progress: 'Work in progress',
  resolved: 'Marked resolved',
  open: 'Reopened'
}

const EXCERPT_LENGTH = 160

function excerpt(text) {
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH)}...` : text
}

// What each kind of step looks like. Status steps take the icon and color of their status.
export const TIMELINE_KINDS = {
  report: { icon: Megaphone, color: '#0F766E' },
  created: { icon: Layers, color: '#0F766E' },
  response: { icon: MessageSquareText, color: '#134E4A' }
}

/**
 * Every step of an issue in order: first report, became an issue, each status change, each official response.
 * data: { issue, history, responses } as returned by GET /api/issues/:id.
 * Returns [{ key, kind, status?, at, title, text }] sorted by time (rank breaks a tie, so the first report always
 * comes before "Became an issue").
 */
export function buildTimeline({ issue, history, responses }) {
  const events = [
    {
      key: 'first-report',
      kind: 'report',
      at: issue.stats.firstReportedAt,
      title: 'First report',
      text: 'A student reported this problem.',
      rank: 0
    }
  ]

  for (const row of history) {
    if (row.oldStatus === null) {
      events.push({
        key: `history-${row.id}`,
        kind: 'created',
        at: row.changedAt,
        title: 'Became an issue',
        text: row.note || 'Similar reports were grouped into one issue.',
        rank: 1
      })
    } else {
      events.push({
        key: `history-${row.id}`,
        kind: 'status',
        status: row.newStatus,
        at: row.changedAt,
        title: STATUS_EVENT_TITLES[row.newStatus] || 'Status changed',
        text: row.note || '',
        rank: 2
      })
    }
  }

  for (const response of responses) {
    events.push({
      key: `response-${response.id}`,
      kind: 'response',
      at: response.createdAt,
      title: 'Official response',
      text: excerpt(response.body),
      rank: 3
    })
  }

  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.rank - b.rank)
}