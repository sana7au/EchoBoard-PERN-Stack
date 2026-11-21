import config from '../config/env.js'

// H22 check: the building panel and the map pins show the same numbers as the feed.
//
//   node src/db/mapCheck.js
//
// The server must be running (npm run dev). Run this from the server folder. It only READS data.
// Tip: run  node src/db/pinCheck.js  first, so there are posts of every kind to compare.

const BASE = `http://localhost:${config.port}/api`
const CATEGORIES = ['course', 'facility', 'event', 'faculty', 'other']
const SENTIMENTS = ['positive', 'neutral', 'negative']
const WORLD = 'south=-90&west=-180&north=90&east=180'

let checks = 0
let failures = 0

function check(ok, text) {
  checks += 1

  if (!ok) {
    failures += 1
    console.log(`  FAIL  ${text}`)
  }
}

async function request(path) {
  let response

  try {
    response = await fetch(`${BASE}${path}`)
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  const body = await response.json().catch(() => null)

  return { status: response.status, body }
}

async function getJson(path) {
  const { status, body } = await request(path)

  if (status !== 200) throw new Error(`${path} answered with status ${status}.`)

  return body
}

function queryOf(filters) {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value)
  }

  return params.toString()
}

// How many posts the real feed API returns for one building (it pages 50 at a time).
// The feed only knows category and sentiment, so those are the filters used here.
async function feedCount(buildingId, filters) {
  let count = 0
  let cursor = ''

  for (;;) {
    const params = new URLSearchParams({ buildingId, limit: '50' })

    if (filters.category) params.set('category', filters.category)
    if (filters.sentiment) params.set('sentiment', filters.sentiment)
    if (cursor) params.set('cursor', cursor)

    const data = await getJson(`/posts?${params.toString()}`)
    count += data.posts.length

    if (!data.hasMore) return count

    cursor = data.nextCursor
  }
}

// No filters, each category, each sentiment, then every category together with every sentiment
const COMBOS = [{}]
for (const category of CATEGORIES) COMBOS.push({ category })
for (const sentiment of SENTIMENTS) COMBOS.push({ sentiment })
for (const category of CATEGORIES) {
  for (const sentiment of SENTIMENTS) COMBOS.push({ category, sentiment })
}

async function run() {
  const { buildings } = await getJson('/buildings')

  check(buildings.length > 0, 'There is at least one building')
  console.log(`Comparing ${buildings.length} buildings with ${COMBOS.length} filter combinations each...\n`)

  const expected = new Map() // filter text -> Map(building id -> posts in the feed)

  for (const combo of COMBOS) {
    const text = queryOf(combo)
    const label = text || 'no filters'
    const feedByBuilding = new Map()

    for (const building of buildings) {
      const inFeed = await feedCount(building.id, combo)
      feedByBuilding.set(building.id, inFeed)

      const summary = await getJson(`/buildings/${building.id}/summary${text ? `?${text}` : ''}`)
      const stats = summary.building.stats

      check(stats.posts === inFeed, `${building.name} [${label}]: panel says ${stats.posts}, feed says ${inFeed}`)
      check(
        stats.positive + stats.neutral + stats.negative === stats.posts,
        `${building.name} [${label}]: the sentiment split does not add up to ${stats.posts}`
      )
    }

    expected.set(label, feedByBuilding)

    // The pins must show the same numbers, and with a filter on a building without matches must be hidden
    const pins = await getJson(`/map/pins?${WORLD}${text ? `&${text}` : ''}`)
    const pinById = new Map(pins.pins.map((pin) => [pin.id, pin]))

    for (const building of buildings) {
      const inFeed = feedByBuilding.get(building.id)
      const pin = pinById.get(building.id)

      if (text && inFeed === 0) {
        check(!pin, `${building.name} [${label}]: has no matching posts, so its pin must be hidden`)
      } else {
        check(Boolean(pin), `${building.name} [${label}]: its pin is missing`)

        if (pin) {
          check(pin.stats.posts === inFeed, `${building.name} [${label}]: pin says ${pin.stats.posts}, feed says ${inFeed}`)
        }
      }
    }
  }

  console.log('Category and sentiment filters checked.')

  // Date filters. The feed has no date filter, so these are compared with the unfiltered feed counts.
  const unfiltered = expected.get('no filters')

  const early = await getJson(`/map/pins?${WORLD}&from=2000-01-01`)
  for (const building of buildings) {
    const pin = early.pins.find((item) => item.id === building.id)
    const inFeed = unfiltered.get(building.id)

    if (inFeed === 0) {
      check(!pin, `${building.name} [from 2000]: no posts, so its pin must be hidden`)
    } else {
      check(Boolean(pin) && pin.stats.posts === inFeed, `${building.name} [from 2000]: a date far back must keep every post`)
    }
  }

  const future = await getJson(`/map/pins?${WORLD}&from=2999-12-31`)
  check(future.pins.length === 0, 'A start date far in the future must leave no pins')

  const today = new Date().toISOString().slice(0, 10)
  const todayPins = await getJson(`/map/pins?${WORLD}&from=${today}&to=${today}`)

  for (const pin of todayPins.pins) {
    const summary = await getJson(`/buildings/${pin.id}/summary?from=${today}&to=${today}`)
    check(summary.building.stats.posts === pin.stats.posts, `${pin.name} [today]: pin and panel disagree`)
  }

  console.log('Date filters checked.')

  // Bad input must give a clean 400 error
  const bad = [
    ['an unknown category', `/map/pins?${WORLD}&category=bogus`],
    ['an unknown sentiment', `/map/pins?${WORLD}&sentiment=bogus`],
    ['a date that does not exist', `/map/pins?${WORLD}&from=2026-13-40`],
    ['from later than to', `/map/pins?${WORLD}&from=2026-05-02&to=2026-05-01`],
    ['an unknown category in the panel', `/buildings/${buildings[0].id}/summary?category=bogus`]
  ]

  for (const [name, path] of bad) {
    const { status } = await request(path)
    check(status === 400, `${name} should answer 400, not ${status}`)
  }

  console.log('Error handling checked.')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The panel, the pins and the feed agree.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run().catch((error) => {
  console.error('Map check failed:', error.message)
  process.exitCode = 1
})