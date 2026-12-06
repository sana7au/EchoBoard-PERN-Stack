import { Ban, CircleAlert, CircleCheck, CircleX, Layers, ListChecks, Lock, MessageSquareText, Scissors, Trash2, Users } from 'lucide-react'
import { CATEGORY_BY_VALUE } from './feed.js'
import { ISSUE_STATUS_STYLES } from './issues.js'
import { ROLE_STYLES } from './roles.js'

// Helpers for the audit log page (H34, FR21).

export const ENTITY_OPTIONS = [
  { value: 'post', label: 'Posts' },
  { value: 'issue', label: 'Issues' },
  { value: 'poll', label: 'Polls' },
  { value: 'user', label: 'Users and roles' }
]

export const ENTITY_LABELS = { post: 'Post', issue: 'Issue', poll: 'Poll', user: 'User' }

const ENTITY_VALUES = ENTITY_OPTIONS.map((item) => item.value)

// Every action is an icon plus a word, never color alone
const ACTION_INFO = {
  approve_post: { label: 'Approved a post', icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' },
  reject_post: { label: 'Rejected a post', icon: CircleX, color: '#D55E00', text: '#a84300', tint: '#fbece1' },
  ban_pseudonym: { label: 'Banned a pseudonym', icon: Ban, color: '#D55E00', text: '#a84300', tint: '#fbece1' },
  merge_issues: { label: 'Merged issues', icon: Layers, color: '#0F766E', text: '#134e4a', tint: '#e6f6f4' },
  split_issue: { label: 'Split an issue', icon: Scissors, color: '#0F766E', text: '#134e4a', tint: '#e6f6f4' },
  change_issue_status: { label: 'Changed issue status', icon: ListChecks, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  post_response: { label: 'Posted an official response', icon: MessageSquareText, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  close_poll: { label: 'Closed a poll', icon: Lock, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  delete_poll: { label: 'Deleted a poll', icon: Trash2, color: '#D55E00', text: '#a84300', tint: '#fbece1' },
  change_user_role: { label: 'Changed a role', icon: Users, color: '#E69F00', text: '#7a5200', tint: '#fdf3dc' }
}

const FALLBACK = { icon: CircleAlert, color: '#8C8573', text: '#5f594b', tint: '#f1efe9' }

function humanize(text) {
  const words = String(text).replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').toLowerCase().trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// An action the page does not know yet still shows up, with a readable name
export function auditInfo(action) {
  return ACTION_INFO[action] || { ...FALLBACK, label: humanize(action) }
}

export function actionLabel(action) {
  return auditInfo(action).label
}

const statusLabel = (status) => (ISSUE_STATUS_STYLES[status] ? ISSUE_STATUS_STYLES[status].label : status)
const roleLabel = (role) => (ROLE_STYLES[role] ? ROLE_STYLES[role].label : role)

// The main line of a row: what the action was about
export function auditSubject(entry) {
  const d = entry.details || {}

  switch (entry.action) {
    case 'merge_issues':
      return `${d.sourceTitle || 'An issue'} into ${d.targetTitle || 'another issue'}`
    case 'split_issue':
    case 'change_issue_status':
    case 'post_response':
      return d.title || 'An issue'
    case 'approve_post':
    case 'reject_post':
    case 'ban_pseudonym': {
      const category = CATEGORY_BY_VALUE[d.category]
      return `${d.target || 'A post'}${category ? ` (${category.label})` : ''}`
    }
    case 'change_user_role':
      return d.email || 'A user'
    default:
      return d.title || d.target || d.email || ''
  }
}

// Keys already shown in the main line, and ids (which mean nothing to a reader)
const SUBJECT_KEYS = new Set(['title', 'target', 'category', 'email', 'sourceTitle', 'targetTitle', 'newTitle', 'from', 'to'])

// The small lines under a row: the reason, the numbers, the status or role that changed
export function auditNotes(entry) {
  const d = entry.details || {}
  const notes = []

  if (entry.action === 'change_issue_status' && d.from && d.to) {
    notes.push(`Status: ${statusLabel(d.from)} to ${statusLabel(d.to)}`)
  }

  if (entry.action === 'change_user_role' && d.from && d.to) {
    notes.push(`Role: ${roleLabel(d.from)} to ${roleLabel(d.to)}`)
  }

  if (entry.action === 'split_issue' && d.newTitle) {
    notes.push(`New issue: ${d.newTitle}`)
  }

  for (const [key, value] of Object.entries(d)) {
    if (SUBJECT_KEYS.has(key) || /Id$/.test(key)) continue

    if (typeof value === 'string' && value) notes.push(`${humanize(key)}: ${value}`)
    else if (typeof value === 'number' && value > 0) notes.push(`${humanize(key)}: ${value}`)
    else if (value === true) notes.push(`${humanize(key)}: yes`)
  }

  return notes
}

// ---------------------------------------------------------------
// Filters (they live in the address bar, like the other staff pages)
//   /staff/audit?entity=user&action=change_user_role&from=2026-11-01&to=2026-11-26
// ---------------------------------------------------------------
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function validDate(text) {
  if (!text || !DATE_PATTERN.test(text)) return ''

  const parsed = new Date(`${text}T00:00:00Z`)

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : ''
}

// The address-bar filters (the search text is kept by the page). Anything wrong in a hand-edited URL is ignored.
export function readAuditFilters(searchParams) {
  const entity = searchParams.get('entity')
  const action = searchParams.get('action')

  let from = validDate(searchParams.get('from') || '')
  let to = validDate(searchParams.get('to') || '')

  // A range that runs backwards is dropped completely
  if (from && to && from > to) {
    from = ''
    to = ''
  }

  return {
    entity: ENTITY_VALUES.includes(entity) ? entity : '',
    action: action && /^[a-z_]{1,30}$/.test(action) ? action : '',
    from,
    to
  }
}

// The filters (including the search text q) as a query string for the API. Empty filters are left out.
export function auditFiltersToQuery(filters) {
  const params = new URLSearchParams()

  for (const key of ['entity', 'action', 'q', 'from', 'to']) {
    if (filters[key]) params.set(key, filters[key])
  }

  return params.toString()
}

// How many filters are on. The two dates count as one date range.
export function countAuditFilters(filters) {
  return (
    (filters.entity ? 1 : 0) +
    (filters.action ? 1 : 0) +
    (filters.q ? 1 : 0) +
    (filters.from || filters.to ? 1 : 0)
  )
}