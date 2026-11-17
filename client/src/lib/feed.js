// Shared options for the feedback feed (H10).
// Sentiment colors follow the plan: colorblind-safe, and always shown with an icon and a text label.

import {
  BookOpen,
  Building2,
  CalendarDays,
  CircleCheck,
  GraduationCap,
  Minus,
  Tag,
  TriangleAlert
} from 'lucide-react'

export const CATEGORIES = [
  { value: 'course', label: 'Course', icon: BookOpen },
  { value: 'facility', label: 'Facility', icon: Building2 },
  { value: 'event', label: 'Event', icon: CalendarDays },
  { value: 'faculty', label: 'Faculty', icon: GraduationCap },
  { value: 'other', label: 'Other', icon: Tag }
]

export const CATEGORY_BY_VALUE = Object.fromEntries(CATEGORIES.map((item) => [item.value, item]))

// color: icon and border. text: darker shade so the label passes contrast on the tinted background.
export const SENTIMENTS = [
  { value: 'positive', label: 'Positive', icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' },
  { value: 'neutral', label: 'Neutral', icon: Minus, color: '#8C8573', text: '#5f594b', tint: '#f1efe9' },
  { value: 'negative', label: 'Negative', icon: TriangleAlert, color: '#D55E00', text: '#a84300', tint: '#fbece1' }
]

export const SENTIMENT_BY_VALUE = Object.fromEntries(SENTIMENTS.map((item) => [item.value, item]))

// The values match the ?sort= parameter of GET /api/posts
export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first', description: 'The latest feedback on top' },
  { value: 'top', label: 'Most supported', description: 'Most me-toos first' },
  { value: 'oldest', label: 'Oldest first', description: 'The earliest feedback on top' }
]

export const PAGE_SIZE = 20

export function timeAgo(iso) {
  const time = new Date(iso).getTime()

  if (Number.isNaN(time)) return ''

  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))

  if (seconds < 60) return 'just now'

  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`

  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`

  const days = Math.round(hours / 24)
  if (days < 30) return `${days} d ago`

  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
}