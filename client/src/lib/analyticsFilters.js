import { CATEGORIES, SENTIMENTS } from './feed.js'

// The filters of the analytics page (FR17). They live in the address bar:
//   /staff/analytics?category=facility&sentiment=negative&departmentId=<id>&from=2026-10-01&to=2026-11-21
// so refresh, back and shared links all keep them. The same names are used by GET /api/staff/analytics/*.

const CATEGORY_VALUES = CATEGORIES.map((item) => item.value)
const SENTIMENT_VALUES = SENTIMENTS.map((item) => item.value)
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const FILTER_KEYS = ['category', 'sentiment', 'departmentId', 'from', 'to']

export const EMPTY_FILTERS = { category: '', sentiment: '', departmentId: '', from: '', to: '' }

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
  const departmentId = searchParams.get('departmentId')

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
    departmentId: departmentId && UUID_PATTERN.test(departmentId) ? departmentId : '',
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
    (filters.departmentId ? 1 : 0) +
    (filters.from || filters.to ? 1 : 0)
  )
}