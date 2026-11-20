import { BookOpen, Building2, CircleCheck, CircleDot, Landmark, ListChecks, Radio, School, CalendarClock } from 'lucide-react'

// Shared options and helpers for the polls pages (H16).

// The three tabs. They are real pages, so the address bar and the Polls menu always agree.
export const POLL_TABS = [
  { status: 'open', path: '/polls', label: 'Active', emptyTitle: 'No active polls right now', emptyText: 'When staff open a poll, it shows up here.' },
  { status: 'upcoming', path: '/polls/upcoming', label: 'Upcoming', emptyTitle: 'No upcoming polls', emptyText: 'Polls that are planned to open later show up here.' },
  { status: 'closed', path: '/polls/completed', label: 'Completed', emptyTitle: 'No completed polls yet', emptyText: 'Final results of closed polls show up here.' }
]

export const TAB_PATH_BY_STATUS = Object.fromEntries(POLL_TABS.map((tab) => [tab.status, tab.path]))

// Status is always an icon plus a word, never color alone
export const POLL_STATUS_STYLES = {
  open: { label: 'Open', icon: Radio, color: '#0F766E', text: '#0F766E', tint: '#E6F6F4' },
  upcoming: { label: 'Upcoming', icon: CalendarClock, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  closed: { label: 'Completed', icon: CircleCheck, color: '#8C8573', text: '#5f594b', tint: '#f1efe9' }
}

export const TARGET_ICONS = { campus: School, department: Landmark, course: BookOpen, facility: Building2 }

export const TYPE_INFO = {
  single: { label: 'Single choice', hint: 'Choose one option.', icon: CircleDot },
  multiple: { label: 'Multiple choice', hint: 'Choose one or more options.', icon: ListChecks }
}

export const POLL_PAGE_SIZE = 12

const pad = (value) => String(value).padStart(2, '0')

// 2d 5h while far away, 3h 20m within a day, then a ticking 12:05 for the last hour
export function formatRemaining(ms) {
  if (ms <= 0) return '0:00'

  const total = Math.ceil(ms / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60

  if (days >= 1) return `${days}d ${hours}h`
  if (hours >= 1) return `${hours}h ${minutes}m`
  return `${minutes}:${pad(seconds)}`
}

// The status as it is right now. A poll can pass its start or end time while a page stays open,
// so this works from the dates (and the server's clock) instead of waiting for a reload.
export function displayStatus(poll, serverNow) {
  const closed = Date.parse(poll.closesAt) <= serverNow

  if (poll.status === 'closed' || closed) return 'closed'
  if (poll.status === 'upcoming' && Date.parse(poll.opensAt) > serverNow) return 'upcoming'

  return 'open'
}