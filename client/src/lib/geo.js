// Small distance helpers for the location picker (H23). They run in the browser only.
// The coordinates here are never sent to the server and never saved.

const EARTH_RADIUS_M = 6371000

const toRadians = (degrees) => (degrees * Math.PI) / 180

// Haversine distance between two points, in meters
export function distanceMeters(latA, lngA, latB, lngB) {
  const dLat = toRadians(latB - latA)
  const dLng = toRadians(lngB - lngA)

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(latA)) * Math.cos(toRadians(latB)) * Math.sin(dLng / 2) ** 2

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)))
}

// The building whose center is closest to a point.
// Returns { building, meters }, or null when there are no buildings or the closest one is farther than maxMeters.
export function nearestBuilding(lat, lng, buildings, maxMeters = Infinity) {
  let best = null

  for (const building of buildings) {
    if (typeof building.latitude !== 'number' || typeof building.longitude !== 'number') continue

    const meters = distanceMeters(lat, lng, building.latitude, building.longitude)

    if (!best || meters < best.meters) {
      best = { building, meters }
    }
  }

  return best && best.meters <= maxMeters ? best : null
}

// "85 m" under a kilometer (rounded to 5 m), "1.4 km" above it
export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return ''

  if (meters < 1000) return `${Math.round(meters / 5) * 5} m`

  return `${(meters / 1000).toFixed(1)} km`
}