import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import L from '../lib/leafletCluster.js'
import { PIN_INFO, kindOf, pinMarkup } from '../lib/pinStyle.js'

const PIN_SIZE = 40

// "Negative · 4 feedback posts" or "No feedback yet". The sentiment is in words, never color alone.
function describe(pin) {
  const posts = pin.stats.posts

  if (posts === 0) return 'No feedback yet'

  return `${PIN_INFO[kindOf(pin.stats)].short} · ${posts} feedback ${posts === 1 ? 'post' : 'posts'}`
}

function pinIcon(pin) {
  return L.divIcon({
    className: 'eb-pin-wrap',
    html: pinMarkup(kindOf(pin.stats), pin.stats.posts),
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_SIZE / 2, PIN_SIZE / 2],
    popupAnchor: [0, -PIN_SIZE / 2]
  })
}

// The bubble that stands for several buildings that are close together at this zoom level
function clusterIcon(cluster) {
  const buildings = cluster.getChildCount()
  const posts = cluster.getAllChildMarkers().reduce((sum, marker) => sum + (marker.options.posts || 0), 0)

  return L.divIcon({
    className: 'eb-cluster',
    html:
      `<span class="eb-cluster-bubble">${buildings}` +
      `<span class="eb-sr"> buildings with ${posts} feedback posts. Press Enter to zoom in.</span></span>`,
    iconSize: L.point(44, 44)
  })
}

// Text built from DOM nodes with textContent, so a building name can never inject HTML
function textBlock(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.textContent = text
  return node
}

function buildTooltip(pin) {
  const root = document.createElement('div')
  root.className = 'eb-tip'
  root.appendChild(textBlock('strong', '', pin.name))
  root.appendChild(textBlock('span', '', describe(pin)))
  return root
}

function buildPopup(pin) {
  const root = document.createElement('div')
  root.className = 'eb-popup'
  root.appendChild(textBlock('strong', '', pin.name))
  root.appendChild(textBlock('div', '', pin.department ? pin.department.name : 'Shared by all departments'))
  root.appendChild(textBlock('div', '', describe(pin)))

  if (pin.stats.posts > 0) {
    root.appendChild(textBlock('div', '', `${pin.stats.negative} negative`))
  }

  return root
}

function createMarker(pin, canHover) {
  const marker = L.marker([pin.latitude, pin.longitude], {
    icon: pinIcon(pin),
    keyboard: true,
    riseOnHover: true,
    posts: pin.stats.posts
  })

  marker.bindPopup(buildPopup(pin))

  // A tooltip on hover. A touch screen has no hover, so a tap shows only the popup there.
  if (canHover) {
    marker.bindTooltip(buildTooltip(pin), { direction: 'top', offset: [0, -PIN_SIZE / 2], opacity: 1, className: 'eb-tooltip' })
  }

  // The popup replaces the tooltip while it is open
  marker.on('popupopen', () => marker.closeTooltip())

  // Runs each time the pin appears on the map (its element is new each time). A divIcon has no alt text,
  // so the name and the sentiment are put in an aria-label. Keyboard focus shows the tooltip like hovering does.
  marker.on('add', () => {
    const element = marker.getElement()
    if (!element) return

    element.setAttribute('aria-label', `${pin.name}. ${describe(pin)}. Press Enter for details.`)
    element.addEventListener('focus', () => marker.openTooltip())
    element.addEventListener('blur', () => marker.closeTooltip())
  })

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

    const canHover = window.matchMedia('(hover: hover)').matches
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

      const marker = createMarker(pin, canHover)
      known.set(pin.id, { marker, signature })
      fresh.push(marker)
    }

    if (fresh.length > 0) group.addLayers(fresh)
  }, [pins, map])

  return null
}