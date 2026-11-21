import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CircleAlert, LoaderCircle, RotateCcw } from 'lucide-react'
import { useBuildingList } from '../lib/useBuildingList.js'
import { useMapPins } from '../lib/useMapPins.js'
import MapView from '../components/MapView.jsx'
import MapLegend from '../components/MapLegend.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

// The campus map page (/map). H22 adds the filters and the building panel.
export default function CampusMap() {
  const list = useBuildingList()
  const { pins, truncated, limit, status, error, requestBounds, retry } = useMapPins()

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

  const summary =
    status === 'idle'
      ? 'Finding buildings...'
      : `Showing ${pins.length} of ${list.buildings.length} ${list.buildings.length === 1 ? 'building' : 'buildings'} in view`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Campus map</h1>
          <p className="mt-2 max-w-xl text-text-muted">
            See which buildings students are talking about. A green circle is mostly positive, a grey square is mixed,
            and an orange triangle is mostly negative. The number is how many feedback posts the building has. Pins that
            are close together merge into a bubble, so zoom in to split them.
          </p>
        </div>

        <Link
          to="/map/buildings"
          className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
        >
          <Building2 size={16} aria-hidden="true" />
          Building list
        </Link>
      </header>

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

      <div className="mt-2">
        {mapReady ? (
          <MapView bounds={bounds} pins={pins} onViewChange={requestBounds} />
        ) : (
          <div className="h-[70vh] min-h-105 rounded-2xl border border-[#e7e1d3] bg-mist p-4" role="status" aria-label="Loading the map">
            <Skeleton className="h-full w-full rounded-xl" />
          </div>
        )}
      </div>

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