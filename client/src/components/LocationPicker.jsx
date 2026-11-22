import { useMemo, useRef, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMapEvents } from 'react-leaflet'
import { Building2, CircleAlert, Info, ListChecks, MapPin, ShieldCheck, WifiOff, X } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { LIMITS } from '../lib/postForm.js'
import { nearestBuilding } from '../lib/geo.js'
import { useBuildings } from '../lib/useBuildings.js'
import { useMediaQuery } from '../lib/useMediaQuery.js'

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// Used only when there are no buildings to fit (the town of Kamra), the same as the main map
const FALLBACK_CENTER = [33.8576, 72.3933]
const FALLBACK_ZOOM = 15
const MIN_ZOOM = 13
const MAX_ZOOM = 19

// A tap farther than this from every building does not pick anything
const MAX_SNAP_METERS = 150
const TILE_ERRORS_BEFORE_MESSAGE = 3

const inputClass =
  'h-11 w-full rounded-xl border bg-white px-4 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal disabled:cursor-not-allowed disabled:bg-off-white'

const tabBase =
  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal disabled:cursor-not-allowed disabled:opacity-50'

function FieldError({ id, message }) {
  if (!message) return null

  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-[#a84300]">
      <CircleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  )
}

// Reads a tap on the map and gives it to the picker. The point is only passed on, never stored.
function TapHandler({ onTap }) {
  useMapEvents({
    click: (event) => onTap(event.latlng.lat, event.latlng.lng)
  })

  return null
}

// The small map: one dot per building. Tapping the map or a dot picks the nearest building.
function PickerMap({ buildings, selectedId, onPick, onTap }) {
  // A phone page scrolls by dragging, so dragging the small map is only on for a mouse.
  // Zoom buttons and pinch zoom still work everywhere.
  const canDrag = useMediaQuery('(hover: hover)')

  const [tilesFailed, setTilesFailed] = useState(false)
  const errorCount = useRef(0)

  const bounds = useMemo(() => {
    if (buildings.length === 0) return null

    const latitudes = buildings.map((building) => building.latitude)
    const longitudes = buildings.map((building) => building.longitude)

    return [
      [Math.min(...latitudes), Math.min(...longitudes)],
      [Math.max(...latitudes), Math.max(...longitudes)]
    ]
  }, [buildings])

  const handleTileError = () => {
    errorCount.current += 1
    if (errorCount.current >= TILE_ERRORS_BEFORE_MESSAGE) setTilesFailed(true)
  }

  // One tile arriving means the connection works again
  const handleTileLoad = () => {
    errorCount.current = 0
    setTilesFailed(false)
  }

  return (
    <div className="relative">
      <div
        role="region"
        aria-label="Map for choosing a building"
        className="h-72 overflow-hidden rounded-2xl border border-[#e7e1d3] bg-mist"
      >
        <MapContainer
          bounds={bounds || undefined}
          boundsOptions={{ padding: [32, 32], maxZoom: 18 }}
          center={bounds ? undefined : FALLBACK_CENTER}
          zoom={bounds ? undefined : FALLBACK_ZOOM}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          scrollWheelZoom={false}
          dragging={canDrag}
          className="eb-map"
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            url={TILE_URL}
            attribution={ATTRIBUTION}
            maxZoom={MAX_ZOOM}
            eventHandlers={{ tileerror: handleTileError, tileload: handleTileLoad }}
          />

          <TapHandler onTap={onTap} />

          {buildings.map((building) => {
            const selected = building.id === selectedId

            return (
              <CircleMarker
                key={building.id}
                center={[building.latitude, building.longitude]}
                radius={selected ? 14 : 9}
                bubblingMouseEvents={false}
                pathOptions={{
                  color: '#ffffff',
                  weight: 3,
                  fillColor: selected ? '#134e4a' : '#0f766e',
                  fillOpacity: 1
                }}
                eventHandlers={{ click: () => onPick(building) }}
              >
                <Tooltip direction="top" offset={[0, -8]}>
                  {building.name}
                </Tooltip>
              </CircleMarker>
            )
          })}
        </MapContainer>
      </div>

      {tilesFailed && (
        <p
          role="status"
          className="mt-2 flex items-start gap-2 rounded-xl border border-[#E69F00] bg-[#fdf3dc] p-3 text-xs text-[#7a5200]"
        >
          <WifiOff size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          The map background could not load. The dots still work, and you can also pick from the list.
        </p>
      )}
    </div>
  )
}

/**
 * The location part of the post form (FR33): choose a building from the list or by tapping the map.
 *   form    the form state of the page (buildingId, floor, room)
 *   errors  field errors of the page
 *   update  update(field, value) of the page
 * Only the building id, floor and room are ever saved with a post. The tapped point is used in the browser
 * to find the nearest building center and is thrown away at once.
 */
export default function LocationPicker({ form, errors, update }) {
  const { status, buildings } = useBuildings()
  const [mode, setMode] = useState('list') // 'list' | 'map'
  const [hint, setHint] = useState('')

  const ready = status === 'ready' && buildings.length > 0
  const selected = buildings.find((building) => building.id === form.buildingId) || null

  const pick = (building) => {
    update('buildingId', building.id)
    setHint(`Snapped to the center of ${building.name}.`)
  }

  // A tap on the map: find the nearest building center. A tap far from every building picks nothing.
  const handleTap = (lat, lng) => {
    const found = nearestBuilding(lat, lng, buildings, MAX_SNAP_METERS)

    if (!found) {
      setHint('That spot is not close to a building. Tap nearer to one, or pick from the list.')
      return
    }

    pick(found.building)
  }

  const clear = () => {
    update('buildingId', '')
    update('floor', '')
    update('room', '')
    setHint('')
  }

  const switchMode = (next) => {
    setMode(next)
    setHint('')
  }

  return (
    <div>
      <p className="text-sm font-semibold text-ink-teal">
        Building <span className="font-normal text-text-muted">(optional)</span>
      </p>
      <p className="mt-0.5 text-xs text-text-muted">
        Only the building is saved, never an exact position. It helps the campus map.
      </p>

      {/* Two ways to choose */}
      <div role="group" aria-label="How to choose the building" className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={mode === 'list'}
          onClick={() => switchMode('list')}
          className={`${tabBase} ${
            mode === 'list'
              ? 'border-deep-teal bg-deep-teal text-white'
              : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
          }`}
        >
          <ListChecks size={15} aria-hidden="true" />
          Choose from list
        </button>

        <button
          type="button"
          aria-pressed={mode === 'map'}
          onClick={() => switchMode('map')}
          disabled={!ready}
          className={`${tabBase} ${
            mode === 'map'
              ? 'border-deep-teal bg-deep-teal text-white'
              : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
          }`}
        >
          <MapPin size={15} aria-hidden="true" />
          Tap the map
        </button>

        {selected && (
          <button
            type="button"
            onClick={clear}
            className="ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
          >
            <X size={13} aria-hidden="true" />
            Clear building
          </button>
        )}
      </div>

      {/* List mode */}
      {mode === 'list' && (
        <div className="mt-3">
          <label htmlFor="field-building" className="sr-only">
            Building
          </label>
          <select
            id="field-building"
            value={form.buildingId}
            onChange={(event) => {
              update('buildingId', event.target.value)
              setHint('')
            }}
            disabled={status !== 'ready'}
            aria-invalid={Boolean(errors.buildingId)}
            className={`${inputClass} ${errors.buildingId ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
          >
            <option value="">
              {status === 'loading'
                ? 'Loading buildings...'
                : status === 'error'
                  ? 'Building list unavailable'
                  : 'No specific building'}
            </option>
            {buildings.map((building) => (
              <option key={building.id} value={building.id}>
                {building.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Map mode */}
      {mode === 'map' && ready && (
        <div className="mt-3">
          <PickerMap buildings={buildings} selectedId={form.buildingId} onPick={pick} onTap={handleTap} />

          <p
            id="field-building"
            tabIndex={-1}
            className="mt-3 flex items-center gap-2 text-sm text-text-main outline-none"
          >
            <Building2 size={16} aria-hidden="true" className="shrink-0 text-deep-teal" />
            {selected ? (
              <span>
                Selected: <span className="font-semibold text-ink-teal">{selected.name}</span>
              </span>
            ) : (
              <span className="text-text-muted">Tap the map near a building. It snaps to the building center.</span>
            )}
          </p>
        </div>
      )}

      {/* What just happened (kept short, read out by screen readers) */}
      <p aria-live="polite" className="mt-1.5 min-h-5 text-xs text-text-muted">
        {hint}
      </p>

      <FieldError id="error-building" message={errors.buildingId} />

      {status === 'error' && <p className="mt-1.5 text-xs text-text-muted">You can skip this and still post.</p>}

      {/* Privacy line */}
      <p className="mt-2 flex items-start gap-2 rounded-xl bg-mist p-3 text-xs leading-relaxed text-text-main">
        <ShieldCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
        <span>
          Your tap is only used on your device to find the nearest building. No position is sent or saved, only
          the building.
        </span>
      </p>

      {/* Floor and room, once a building is chosen */}
      {form.buildingId && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="field-floor" className="text-xs font-semibold text-ink-teal">
              Floor <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <input
              id="field-floor"
              type="text"
              value={form.floor}
              onChange={(event) => update('floor', event.target.value)}
              maxLength={LIMITS.floorMax}
              placeholder="2"
              autoComplete="off"
              aria-invalid={Boolean(errors.floor)}
              className={`${inputClass} mt-1 ${errors.floor ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
            />
            <FieldError id="error-floor" message={errors.floor} />
          </div>

          <div>
            <label htmlFor="field-room" className="text-xs font-semibold text-ink-teal">
              Room <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <input
              id="field-room"
              type="text"
              value={form.room}
              onChange={(event) => update('room', event.target.value)}
              maxLength={LIMITS.roomMax}
              placeholder="204"
              autoComplete="off"
              aria-invalid={Boolean(errors.room)}
              className={`${inputClass} mt-1 ${errors.room ? 'border-[#D55E00]' : 'border-[#e7e1d3]'}`}
            />
            <FieldError id="error-room" message={errors.room} />
          </div>
        </div>
      )}

      {!selected && form.buildingId === '' && mode === 'list' && status === 'ready' && buildings.length === 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-text-muted">
          <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          No buildings are set up yet. Run npm run db:reset to seed them.
        </p>
      )}
    </div>
  )
}