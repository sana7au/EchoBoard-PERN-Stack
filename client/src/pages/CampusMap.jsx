import { useCallback, useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Building2, CircleAlert, Eraser, LoaderCircle, LocateFixed, MapPin, RotateCcw } from 'lucide-react'
import { useBuildingList } from '../lib/useBuildingList.js'
import { useMapPins } from '../lib/useMapPins.js'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { countActive, readFilters } from '../lib/mapFilters.js'
import MapView from '../components/MapView.jsx'
import MapFilters from '../components/MapFilters.jsx'
import MapLegend from '../components/MapLegend.jsx'
import BuildingPanel from '../components/BuildingPanel.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The campus map page (/map): filters, the map with pins, and the building panel.
// The address bar is the single source of truth, so refresh, back and shared links all work:
//   /map?category=facility&sentiment=negative&from=2026-11-14&building=<id>
export default function CampusMap() {
  const [searchParams, setSearchParams] = useSearchParams()
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  const filters = useMemo(() => readFilters(searchParams), [searchParams])
  const active = countActive(filters)

  const buildingParam = searchParams.get('building')
  const selectedId = buildingParam && UUID_PATTERN.test(buildingParam) ? buildingParam : ''

  const list = useBuildingList()
  const { pins, truncated, limit, status, error, requestBounds, retry } = useMapPins(filters)

  const selectedPin = pins.find((pin) => pin.id === selectedId) || null

  const setParams = useCallback(
    (changes, replace = false) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)

          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }

          return next
        },
        { replace }
      )
    },
    [setSearchParams]
  )

  // Filter changes replace the history entry, so Back does not step through every click
  const changeFilters = (changes) => setParams(changes, true)
  const clearFilters = () => setParams({ category: '', sentiment: '', status: '', from: '', to: '' }, true)

  // Selecting a building adds a history entry, so Back closes the panel
  const selectBuilding = (id) => setParams({ building: id })
  const closePanel = useCallback(() => setParams({ building: '' }, true), [setParams])

  // Escape closes the bottom sheet on a phone
  useEffect(() => {
    if (isDesktop || !selectedId) return undefined

    const onKeyDown = (event) => {
      if (event.key === 'Escape') closePanel()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isDesktop, selectedId, closePanel])

  // Where the map starts: a box around every building
  const bounds = useMemo(() => {
    if (list.buildings.length === 0) return null

    const latitudes = list.buildings.map((building) => building.latitude)
    const longitudes = list.buildings.map((building) => building.longitude)

    return [
      [Math.min(...latitudes), Math.min(...longitudes)],
      [Math.max(...latitudes), Math.max(...longitudes)]
    ]
  }, [list.buildings])

  // The map is built once, so it waits until the building list has answered (a failed list uses the fallback center)
  const mapReady = list.status === 'ready' || list.status === 'error'

  const total = list.buildings.length
  const summary =
    status === 'idle'
      ? 'Finding buildings...'
      : `Showing ${pins.length} of ${total} ${total === 1 ? 'building' : 'buildings'} in view${active > 0 ? ' with matching feedback' : ''}`

  const nameHint = selectedPin ? selectedPin.name : ''

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Campus map</h1>
          <p className="mt-2 max-w-xl text-text-muted">
            See which buildings students are talking about. A green circle is mostly positive, a grey square is mixed,
            and an orange triangle is mostly negative. The number is how many feedback posts the building has. Use the
            filters to narrow it down, and click a pin to see the details.
          </p>
        </div>

               <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/map/near-me"
            className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
          >
            <LocateFixed size={16} aria-hidden="true" />
            Issues near me
          </Link>

          <Link
            to="/map/buildings"
            className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
          >
            <Building2 size={16} aria-hidden="true" />
            Building list
          </Link>
        </div>
      </header>

      <div className="mt-6">
        <MapFilters filters={filters} onChange={changeFilters} onClear={clearFilters} />
      </div>

      {list.status === 'error' && (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-[#D55E00] bg-[#fbece1] p-3 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">The building list could not be loaded, so the map starts at a default place. {list.error}</span>
          <button
            type="button"
            onClick={list.reload}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#a84300] bg-white px-3.5 py-1 text-sm font-semibold text-[#a84300] transition hover:bg-[#fbece1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D55E00]"
          >
            <RotateCcw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      <div className="mt-5 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
        <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
          {status === 'loading' && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
          {mapReady ? summary : 'Loading the map...'}
        </p>

        {truncated && (
          <p className="text-sm font-medium text-[#7a5200]">More than {limit} buildings are in view. Zoom in to see them all.</p>
        )}

        {status === 'ready' && active > 0 && pins.length === 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-main">
            No building in view has feedback that matches these filters.
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold text-deep-teal underline underline-offset-4 hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <Eraser size={13} aria-hidden="true" />
              Clear filters
            </button>
          </p>
        )}

        {status === 'error' && (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[#a84300]">
            <CircleAlert size={15} aria-hidden="true" className="shrink-0" />
            {error}
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold text-deep-teal underline underline-offset-4 hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Try again
            </button>
          </p>
        )}
      </div>

      <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          {mapReady ? (
            <MapView
              bounds={bounds}
              pins={pins}
              onViewChange={requestBounds}
              selectedId={selectedId}
              selectedPin={selectedPin}
              onSelect={selectBuilding}
              panToTop={!isDesktop}
            />
          ) : (
            <div className="h-[70vh] min-h-105 rounded-2xl border border-[#e7e1d3] bg-mist p-4" role="status" aria-label="Loading the map">
              <Skeleton className="h-full w-full rounded-xl" />
            </div>
          )}
        </div>

        {/* Desktop: the side panel is always there. It shows a hint until a pin is chosen. */}
        {isDesktop && (
          <aside aria-label="Building details" className="lp-card h-[70vh] min-h-105 overflow-y-auto p-5">
            {selectedId ? (
              <BuildingPanel buildingId={selectedId} nameHint={nameHint} filters={filters} onClose={closePanel} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <MapPin size={32} aria-hidden="true" className="text-deep-teal" />
                <h2 className="mt-3 font-heading text-lg font-bold text-ink-teal">Pick a building</h2>
                <p className="mt-1 max-w-xs text-sm text-text-muted">
                  Click a pin on the map to see its feedback numbers, the most common complaint and the latest posts.
                </p>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Mobile: a bottom sheet that appears when a building is selected */}
      {!isDesktop && selectedId && (
        <div
          role="region"
          aria-label="Building details"
          className="ui-slide-up fixed inset-x-0 bottom-0 z-40 max-h-[62vh] overflow-y-auto rounded-t-3xl border border-b-0 border-[#e7e1d3] bg-white p-5 pb-8 shadow-[0_-12px_32px_rgba(19,78,74,0.2)]"
        >
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#d8d2c3]" aria-hidden="true" />
          <BuildingPanel buildingId={selectedId} nameHint={nameHint} filters={filters} onClose={closePanel} />
        </div>
      )}

      <div className="mt-6">
        <MapLegend />
      </div>

      <p className="mt-4 text-xs text-text-muted">
        Prefer a list? Open the{' '}
        <Link to="/map/buildings" className="font-semibold text-deep-teal underline underline-offset-4">
          building list
        </Link>
        . Only the building is saved with a post, never an exact position.
      </p>
    </main>
  )
}