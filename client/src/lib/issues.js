import { CircleCheck, Clock, Eye, Minus, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react'

// Shared options and helpers for the Issues pages (H29).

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
    sort: 'recent',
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