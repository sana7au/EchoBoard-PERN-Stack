import { CATEGORIES, CATEGORY_BY_VALUE, SENTIMENTS, SENTIMENT_BY_VALUE } from './feed.js'

// The filters of the campus map (H22, status added in H25). They live in the address bar:
//   /map?category=facility&sentiment=negative&status=open&from=2026-11-14&to=2026-11-21&building=<id>
// so refresh, back and shared links all keep them.

// The issue statuses of the plan (FR15)
export const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' }
]

const CATEGORY_VALUES = CATEGORIES.map((item) => item.value)
const SENTIMENT_VALUES = SENTIMENTS.map((item) => item.value)
const STATUS_VALUES = STATUS_OPTIONS.map((item) => item.value)
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const FILTER_KEYS = ['category', 'sentiment', 'status', 'from', 'to']

export const EMPTY_FILTERS = { category: '', sentiment: '', status: '', from: '', to: '' }

// A real calendar date or an empty text
function validDate(text) {
  if (!text || !DATE_PATTERN.test(text)) return ''

  const parsed = new Date(`${text}T00:00:00Z`)

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : ''
}

// The filters the page really uses. Anything wrong in a hand-edited URL is ignored.
export function readFilters(searchParams) {
  const category = searchParams.get('category')
  const sentiment = searchParams.get('sentiment')
  const status = searchParams.get('status')

  let from = validDate(searchParams.get('from') || '')
  let to = validDate(searchParams.get('to') || '')

  // A range that runs backwards is dropped completely
  if (from && to && from > to) {
    from = ''
    to = ''
  }

  return {
    category: CATEGORY_VALUES.includes(category) ? category : '',
    sentiment: SENTIMENT_VALUES.includes(sentiment) ? sentiment : '',
    status: STATUS_VALUES.includes(status) ? status : '',
    from,
    to
  }
}

// The filters as a query string for the API (empty filters are left out)
export function filtersToQuery(filters) {
  const params = new URLSearchParams()

  for (const key of FILTER_KEYS) {
    if (filters[key]) params.set(key, filters[key])
  }

  return params.toString()
}

// How many filters are on. The two dates count as one date range.
export function countActive(filters) {
  return (
    (filters.category ? 1 : 0) +
    (filters.sentiment ? 1 : 0) +
    (filters.status ? 1 : 0) +
    (filters.from || filters.to ? 1 : 0)
  )
}

// Words for the filters that are on, for example ["Facility", "Negative", "Open", "2026-11-14 to 2026-11-21"]
export function describeFilters(filters) {
  const words = []

  if (filters.category) words.push(CATEGORY_BY_VALUE[filters.category].label)
  if (filters.sentiment) words.push(SENTIMENT_BY_VALUE[filters.sentiment].label)

  if (filters.status) {
    const option = STATUS_OPTIONS.find((item) => item.value === filters.status)
    words.push(`Issue ${option ? option.label.toLowerCase() : filters.status}`)
  }

  if (filters.from && filters.to) words.push(`${filters.from} to ${filters.to}`)
  else if (filters.from) words.push(`From ${filters.from}`)
  else if (filters.to) words.push(`Until ${filters.to}`)

  return words
}

// The feed page for one building. The feed knows the building, category and sentiment filters, not dates or status.
export function feedHref(buildingId, filters) {
  const params = new URLSearchParams({ building: buildingId })

  if (filters.category) params.set('category', filters.category)
  if (filters.sentiment) params.set('sentiment', filters.sentiment)

  return `/feedback?${params.toString()}`
}

const pad = (value) => String(value).padStart(2, '0')

// A date in the format of a date input (the local calendar day), for example 2026-11-21
export function toLocalDate(ms) {
  const date = new Date(ms)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function daysAgoDate(days, now = Date.now()) {
  return toLocalDate(now - days * 24 * 60 * 60 * 1000)
}