import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import L from '../lib/leafletCluster.js'

const SENTIMENT_WORDS = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative' }

// The pin: a round badge with the number of feedback posts of the building (H21 adds color and shape)
function pinIcon(pin) {
  const posts = pin.stats.posts
  const label = posts > 99 ? '99+' : String(posts)

  return L.divIcon({
    className: 'eb-pin-wrap',
    html: `<span class="eb-pin">${label}</span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -20]
  })
}

// The bubble that stands for several buildings that are close together at this zoom level
function clusterIcon(cluster) {
  return L.divIcon({
    className: 'eb-cluster',
    html: `<span class="eb-cluster-bubble">${cluster.getChildCount()}</span>`,
    iconSize: L.point(44, 44)
  })
}

// The popup is built from DOM nodes with textContent, so a building name can never inject HTML
function buildPopup(pin) {
  const root = document.createElement('div')
  root.className = 'eb-popup'

  const title = document.createElement('strong')
  title.textContent = pin.name
  root.appendChild(title)

  const lines = [
    pin.department ? pin.department.name : 'Shared by all departments',
    `${pin.stats.posts} feedback ${pin.stats.posts === 1 ? 'post' : 'posts'}`
  ]

  if (pin.stats.posts > 0 && pin.stats.sentiment) {
    lines.push(`Average: ${SENTIMENT_WORDS[pin.stats.sentiment]} (${pin.stats.negative} negative)`)
  }

  for (const text of lines) {
    const line = document.createElement('div')
    line.textContent = text
    root.appendChild(line)
  }

  return root
}

function createMarker(pin) {
  const marker = L.marker([pin.latitude, pin.longitude], {
    icon: pinIcon(pin),
    title: pin.name,
    alt: pin.name,
    keyboard: true,
    riseOnHover: true
  })

  marker.bindPopup(buildPopup(pin))
  return marker
}

// Anything that changes how a pin looks or what its popup says
function signatureOf(pin) {
  return [pin.name, pin.latitude, pin.longitude, pin.stats.posts, pin.stats.negative, pin.stats.sentiment].join('|')
}

// A marker cluster group inside the react-leaflet map. pins: the rows from GET /api/map/pins.
export default function MarkerClusterLayer({ pins }) {
  const map = useMap()
  const groupRef = useRef(null)
  const markersRef = useRef(new Map()) // building id -> { marker, signature }

  // The cluster group lives as long as the map does
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const group = L.markerClusterGroup({
      maxClusterRadius: 50,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      spiderfyOnMaxZoom: true,
      animate: !reduceMotion,
      animateAddingMarkers: false,
      iconCreateFunction: clusterIcon
    })

    map.addLayer(group)
    groupRef.current = group

    return () => {
      map.removeLayer(group)
      groupRef.current = null
      markersRef.current = new Map()
    }
  }, [map])

  // Keep the markers in step with the pins: remove what left, add what is new, replace what changed
  useEffect(() => {
    const group = groupRef.current
    if (!group) return

    const known = markersRef.current
    const wanted = new Set(pins.map((pin) => pin.id))

    const gone = []

    for (const [id, entry] of known) {
      if (!wanted.has(id)) {
        gone.push(entry.marker)
        known.delete(id)
      }
    }

    if (gone.length > 0) group.removeLayers(gone)

    const fresh = []

    for (const pin of pins) {
      const signature = signatureOf(pin)
      const existing = known.get(pin.id)

      if (existing && existing.signature === signature) continue
      if (existing) group.removeLayer(existing.marker)

      const marker = createMarker(pin)
      known.set(pin.id, { marker, signature })
      fresh.push(marker)
    }

    if (fresh.length > 0) group.addLayers(fresh)
  }, [pins, map])

  return null
}