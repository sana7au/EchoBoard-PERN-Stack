import { campusBuildings } from './campusBuildings.js'

// Lists the named buildings around the campus from OpenStreetMap (Overpass API, free, no key).
//
//   node src/db/osmBuildings.js                           uses the middle of the buildings in campusBuildings.js
//   node src/db/osmBuildings.js --lat=33.8700 --lon=72.4010
//   node src/db/osmBuildings.js --radius=800              search radius in meters (default 500, at most 2000)
//
// Run it from the server folder. It only READS data and prints lines to paste into campusBuildings.js.
// Not every campus building is named on OpenStreetMap. For the ones that are missing, use openstreetmap.org:
// right click the building, choose "Show address", and copy the coordinates by hand.
//
// Map data: (c) OpenStreetMap contributors, ODbL. The map page (H20) shows this credit on the map.

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
const DEFAULT_RADIUS = 500
const MAX_RADIUS = 2000

function readArg(name) {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`))
  return found ? found.split('=')[1] : undefined
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const round5 = (value) => Math.round(value * 100000) / 100000

// A short code from the first letters of the name, made unique inside this list
function makeCode(name, used) {
  const letters =
    name
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .map((word) => word[0].toUpperCase())
      .join('')
      .slice(0, 8) || 'BLDG'

  let code = letters
  let counter = 2

  while (used.has(code)) {
    code = `${letters}${counter}`
    counter += 1
  }

  used.add(code)
  return code
}

async function run() {
  const lat = Number(readArg('lat') ?? average(campusBuildings.map((item) => item.latitude)))
  const lon = Number(readArg('lon') ?? average(campusBuildings.map((item) => item.longitude)))
  const radius = Number(readArg('radius') ?? DEFAULT_RADIUS)

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error('--lat must be a number from -90 to 90.')
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error('--lon must be a number from -180 to 180.')
  if (!Number.isFinite(radius) || radius < 50 || radius > MAX_RADIUS) {
    throw new Error(`--radius must be a number of meters from 50 to ${MAX_RADIUS}.`)
  }

  const query = `
    [out:json][timeout:25];
    (
      way["building"]["name"](around:${radius},${lat},${lon});
      relation["building"]["name"](around:${radius},${lat},${lon});
      node["amenity"]["name"](around:${radius},${lat},${lon});
      way["amenity"]["name"](around:${radius},${lat},${lon});
    );
    out center tags;`

  console.log(`Asking OpenStreetMap for named places within ${radius} m of ${lat.toFixed(5)}, ${lon.toFixed(5)} ...`)

  let response

  try {
    response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'EchoBoard-student-project'
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(30000)
    })
  } catch {
    throw new Error('Could not reach OpenStreetMap. Check your internet connection and try again.')
  }

  if (response.status === 429 || response.status === 504) {
    throw new Error('The OpenStreetMap server is busy. Wait a minute and run the script again.')
  }

  if (!response.ok) {
    throw new Error(`OpenStreetMap answered with status ${response.status}.`)
  }

  const data = await response.json()
  const seen = new Set()
  const places = []

  for (const element of data.elements || []) {
    const tags = element.tags || {}
    const name = typeof tags.name === 'string' ? tags.name.trim() : ''
    const latitude = element.center ? element.center.lat : element.lat
    const longitude = element.center ? element.center.lon : element.lon

    if (!name || typeof latitude !== 'number' || typeof longitude !== 'number') continue

    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    places.push({
      name,
      latitude: round5(latitude),
      longitude: round5(longitude),
      kind: tags.building ? `building=${tags.building}` : `amenity=${tags.amenity}`
    })
  }

  if (places.length === 0) {
    console.log('\nNo named places were found here.')
    console.log('Check the campus center (try --lat and --lon from openstreetmap.org) or add a larger --radius.')
    console.log('You can also copy coordinates by hand: right click a building on openstreetmap.org > Show address.')
    return
  }

  places.sort((a, b) => a.name.localeCompare(b.name))

  const usedCodes = new Set()

  console.log(`\nFound ${places.length} named ${places.length === 1 ? 'place' : 'places'}. Copy the ones you want into campusBuildings.js:\n`)

  for (const place of places) {
    const code = makeCode(place.name, usedCodes)
    const safeName = place.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

    console.log(
      `  { code: '${code}', name: '${safeName}', latitude: ${place.latitude}, longitude: ${place.longitude}, department: null }, // ${place.kind}`
    )
  }

  console.log('\nKeep your own codes for buildings that are already in the file. Set department to a code such as CS if it belongs to one.')
}

run().catch((error) => {
  console.error('OpenStreetMap lookup failed:', error.message)
  process.exitCode = 1
})