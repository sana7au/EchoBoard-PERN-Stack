import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Building2, RotateCcw, WifiOff } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import MarkerClusterLayer from './MarkerClusterLayer.jsx'

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// Used only when there are no buildings to fit (the town of Kamra)
const FALLBACK_CENTER = [33.8576, 72.3933]
const FALLBACK_ZOOM = 15

const MIN_ZOOM = 13
const MAX_ZOOM = 19
const TILE_ERRORS_BEFORE_MESSAGE = 3

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round5 = (value) => Math.round(value * 100000) / 100000

// The visible area as the server wants it. A zoomed out map can go past the world edge, so the numbers are clamped.
function readBounds(map) {
  const bounds = map.getBounds()

  return {
    south: round5(clamp(bounds.getSouth(), -90, 90)),
    west: round5(clamp(bounds.getWest(), -180, 180)),
    north: round5(clamp(bounds.getNorth(), -90, 90)),
    east: round5(clamp(bounds.getEast(), -180, 180))
  }
}

// Tells the page the visible area once at the start and again after every move or zoom
function ViewWatcher({ onViewChange }) {
  const map = useMap()

  useMapEvents({
    moveend: () => onViewChange(readBounds(map))
  })

  useEffect(() => {
    onViewChange(readBounds(map))
  }, [map, onViewChange])

  return null
}

// On a phone the bottom sheet covers the lower part of the map. When a building is selected, the map slides
// so its pin sits in the upper quarter. It only moves when the selection changes, never while the person drags.
function FocusSelected({ pin, enabled }) {
  const map = useMap()
  const id = pin ? pin.id : ''

  useEffect(() => {
    if (!pin || !enabled) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const size = map.getSize()
    const point = map.latLngToContainerPoint([pin.latitude, pin.longitude])

    map.panBy([point.x - size.x / 2, point.y - size.y * 0.25], { animate: !reduceMotion })
  }, [id])

  return null
}

/**
 * The campus map.
 *   bounds        [[south, west], [north, east]] to fit at the start, or null to use the fallback center
 *   pins          the buildings inside the visible area (from useMapPins)
 *   onViewChange  called with { south, west, north, east } after every move (must be a stable function)
 *   selectedId    the building whose panel is open ('' for none)
 *   selectedPin   the pin of that building when it is on the map (or null)
 *   onSelect      called with a building id when its pin is clicked
 *   panToTop      true on a phone, so a selected pin slides above the bottom sheet
 */
export default function MapView({ bounds, pins, onViewChange, selectedId, selectedPin, onSelect, panToTop }) {
  const tileRef = useRef(null)
  const errorCount = useRef(0)
  const failedRef = useRef(false)
  const [tilesFailed, setTilesFailed] = useState(false)

  const handleTileError = useCallback(() => {
    errorCount.current += 1

    if (errorCount.current >= TILE_ERRORS_BEFORE_MESSAGE && !failedRef.current) {
      failedRef.current = true
      setTilesFailed(true)
    }
  }, [])

  // One tile arriving means the connection works again
  const handleTileLoad = useCallback(() => {
    errorCount.current = 0

    if (failedRef.current) {
      failedRef.current = false
      setTilesFailed(false)
    }
  }, [])

  const retryTiles = useCallback(() => {
    errorCount.current = 0
    failedRef.current = false
    setTilesFailed(false)

    if (tileRef.current) tileRef.current.redraw()
  }, [])

  // When the browser says it is online again, the tiles are asked for again by themselves
  useEffect(() => {
    window.addEventListener('online', retryTiles)
    return () => window.removeEventListener('online', retryTiles)
  }, [retryTiles])

  return (
    <div className="relative h-[70vh] min-h-105 overflow-hidden rounded-2xl border border-[#e7e1d3] bg-mist" role="region" aria-label="Campus map">
      <MapContainer
        bounds={bounds || undefined}
        boundsOptions={{ padding: [48, 48], maxZoom: 18 }}
        center={bounds ? undefined : FALLBACK_CENTER}
        zoom={bounds ? undefined : FALLBACK_ZOOM}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        scrollWheelZoom
        className="eb-map"
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          ref={tileRef}
          url={TILE_URL}
          attribution={ATTRIBUTION}
          maxZoom={MAX_ZOOM}
          eventHandlers={{ tileerror: handleTileError, tileload: handleTileLoad }}
        />
        <MarkerClusterLayer pins={pins} selectedId={selectedId} onSelect={onSelect} />
        <ViewWatcher onViewChange={onViewChange} />
        <FocusSelected pin={selectedPin} enabled={panToTop} />
      </MapContainer>

      {tilesFailed && (
        <div
          role="status"
          className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[#E69F00] bg-[#fdf3dc] p-3 text-sm text-[#7a5200] shadow-md sm:inset-x-auto sm:left-3 sm:max-w-md"
        >
          <WifiOff size={18} aria-hidden="true" className="shrink-0" />
          <p className="min-w-0 flex-1">
            <span className="font-semibold">The map background could not load.</span> Check your internet connection.
            The pins still work, and the building list does not need the map.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={retryTiles}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#7a5200] bg-white px-3.5 py-1 text-sm font-semibold text-[#7a5200] transition hover:bg-[#fdf3dc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E69F00]"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Retry
            </button>
            <Link
              to="/map/buildings"
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-[#7a5200] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#E69F00]"
            >
              <Building2 size={14} aria-hidden="true" />
              Building list
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}