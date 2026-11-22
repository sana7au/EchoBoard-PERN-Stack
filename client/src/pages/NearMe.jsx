import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  CircleAlert,
  LoaderCircle,
  LocateFixed,
  MapPin,
  MessageSquareText,
  RotateCcw,
  SearchX,
  ShieldCheck,
  X
} from 'lucide-react'
import { useBuildingList } from '../lib/useBuildingList.js'
import { useMyLocation } from '../lib/useMyLocation.js'
import { distanceMeters, formatDistance, nearestBuilding } from '../lib/geo.js'
import SentimentChip from '../components/SentimentChip.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const MIN_RADIUS = 50
const MAX_RADIUS = 1500
const RADIUS_STEP = 50
const DEFAULT_RADIUS = 300

// A rough fix (for example from Wi-Fi only) can be off by this much or more. The page says so.
const ROUGH_ACCURACY_METERS = 100

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const ERROR_TEXT = {
  denied: {
    title: 'Location is blocked for this site',
    text: 'EchoBoard can only list nearby buildings if your browser is allowed to share your location. Allow it for this site (the lock icon next to the address), then try again. You can also use the building list or the map instead.'
  },
  unavailable: {
    title: 'Your location could not be found',
    text: 'Your device could not work out where you are. Check that location is turned on, then try again.'
  },
  timeout: {
    title: 'Finding your location took too long',
    text: 'Please try again. It is usually faster outdoors or with location turned on.'
  },
  unsupported: {
    title: 'This browser cannot share a location',
    text: 'Try another browser, or use the building list or the map instead.'
  }
}

function PrivacyNote() {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-mist p-3 text-xs leading-relaxed text-text-main">
      <ShieldCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
      <span>
        Only after you press the button, your browser asks for permission. The distance to each building is worked out
        on your device. Your position is never sent to EchoBoard and never saved.
      </span>
    </p>
  )
}

function BuildingCardSkeleton() {
  return (
    <div className="lp-card p-5" aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      </div>
      <Skeleton className="mt-4 h-4 w-1/2" />
    </div>
  )
}

function NearbyCard({ item, index }) {
  const { building, meters } = item
  const { stats } = building

  return (
    <article className="lp-card feed-card feed-card-in p-5" style={{ '--i': index % 12 }}>
      <header className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist text-deep-teal">
          <Building2 size={20} aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word font-heading text-lg font-bold leading-snug text-ink-teal">{building.name}</h2>
          <p className="text-xs text-text-muted">
            Code {building.code} · {building.department ? building.department.name : 'Shared by all departments'}
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-vanilla px-3 py-1 text-sm font-semibold text-ink-teal">
          <MapPin size={14} aria-hidden="true" />
          {formatDistance(meters)}
          <span className="sr-only"> away</span>
        </span>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#efe9db] pt-3">
        <span className="text-sm text-text-main">
          <span className="font-semibold tabular-nums">{stats.posts}</span>{' '}
          <span className="text-text-muted">{stats.posts === 1 ? 'feedback post' : 'feedback posts'}</span>
        </span>

        {stats.posts > 0 ? (
          <>
            <SentimentChip sentiment={stats.sentiment} />
            <span className="text-sm text-text-muted">
              <span className="font-semibold tabular-nums text-text-main">{stats.negative}</span> negative
            </span>
          </>
        ) : (
          <span className="text-sm text-text-muted">No feedback yet</span>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Link to={`/map?building=${building.id}`} className={`${secondaryButton} py-1.5`}>
            <MapPin size={14} aria-hidden="true" />
            On the map
            <span className="sr-only"> for {building.name}</span>
          </Link>
          <Link to={`/feedback?building=${building.id}`} className={`${secondaryButton} py-1.5`}>
            <MessageSquareText size={14} aria-hidden="true" />
            Feedback
            <span className="sr-only"> for {building.name}</span>
          </Link>
        </div>
      </div>
    </article>
  )
}

// The "Issues near me" page (/map/near-me). Optional: nothing happens until the person presses the button.
export default function NearMe() {
  const { buildings, status: listStatus, error: listError, reload } = useBuildingList()
  const { status, point, request, clear } = useMyLocation()
  const [radius, setRadius] = useState(DEFAULT_RADIUS)

  // Distances are worked out here, in the browser. The point never leaves this component tree.
  const nearby = useMemo(() => {
    if (!point) return []

    return buildings
      .map((building) => ({
        building,
        meters: distanceMeters(point.lat, point.lng, building.latitude, building.longitude)
      }))
      .filter((item) => item.meters <= radius)
      .sort((a, b) => a.meters - b.meters || a.building.name.localeCompare(b.building.name))
  }, [point, buildings, radius])

  // Used by the empty state: the closest building, whatever the radius is
  const closest = useMemo(() => (point ? nearestBuilding(point.lat, point.lng, buildings) : null), [point, buildings])

  const listReady = listStatus === 'ready' || listStatus === 'refreshing'
  const failedAsk = ERROR_TEXT[status]

  const summary =
    status !== 'ready'
      ? ''
      : listStatus === 'loading'
        ? 'Loading buildings...'
        : `Showing ${nearby.length} of ${buildings.length} ${buildings.length === 1 ? 'building' : 'buildings'} within ${formatDistance(radius)}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Issues near me</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              See which buildings around you have feedback, closest first. This is optional and works only after you
              allow your location.
            </p>
          </div>

          <Link to="/map" className={`${secondaryButton} h-11`}>
            <MapPin size={16} aria-hidden="true" />
            Issue map
          </Link>
        </header>

        <div className="mt-6">
          <PrivacyNote />
        </div>

        {/* Idle: nothing has been asked yet */}
        {status === 'idle' && (
          <div className="lp-card mt-6 flex flex-col items-center p-8 text-center sm:p-10">
            <LocateFixed size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Find feedback around you</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              Press the button and allow location in your browser. You can stop at any time, and nothing is stored.
            </p>
            <button type="button" onClick={request} className={`${primaryButton} mt-5`}>
              <LocateFixed size={16} aria-hidden="true" />
              Use my location
            </button>
          </div>
        )}

        {/* Asking: the permission prompt or the position is on its way */}
        {status === 'asking' && (
          <div role="status" className="lp-card mt-6 flex flex-col items-center p-8 text-center sm:p-10">
            <LoaderCircle size={32} aria-hidden="true" className="animate-spin text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Waiting for your location</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              Choose Allow in the browser prompt. This can take a few seconds.
            </p>
            <button type="button" onClick={clear} className={`${secondaryButton} mt-5`}>
              Cancel
            </button>
          </div>
        )}

        {/* Blocked, unavailable, timeout, unsupported */}
        {failedAsk && (
          <div role="alert" className="lp-card mt-6 flex flex-col items-center p-8 text-center sm:p-10">
            <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">{failedAsk.title}</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">{failedAsk.text}</p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {status !== 'unsupported' && (
                <button type="button" onClick={request} className={primaryButton}>
                  <RotateCcw size={16} aria-hidden="true" />
                  Try again
                </button>
              )}
              <Link to="/map/buildings" className={`${secondaryButton} h-11`}>
                <Building2 size={16} aria-hidden="true" />
                Building list
              </Link>
            </div>
          </div>
        )}

        {/* Ready: the radius and the list */}
        {status === 'ready' && (
          <>
            <section aria-labelledby="near-radius-title" className="lp-card mt-6 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="near-radius-title" className="font-heading text-lg font-bold text-ink-teal">
                  Distance
                </h2>
                <button
                  type="button"
                  onClick={clear}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                >
                  <X size={15} aria-hidden="true" />
                  Stop using my location
                </button>
              </div>

              <div className="mt-3 flex items-center gap-4">
                <label htmlFor="near-radius" className="sr-only">
                  Search distance
                </label>
                <input
                  id="near-radius"
                  type="range"
                  min={MIN_RADIUS}
                  max={MAX_RADIUS}
                  step={RADIUS_STEP}
                  value={radius}
                  onChange={(event) => setRadius(Number(event.target.value))}
                  aria-valuetext={`Within ${formatDistance(radius)}`}
                  className="h-2 w-full cursor-pointer accent-deep-teal"
                />
                <output htmlFor="near-radius" className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-teal">
                  {formatDistance(radius)}
                </output>
              </div>

              {point && point.accuracy > ROUGH_ACCURACY_METERS && (
                <p className="mt-3 flex items-start gap-2 text-xs text-[#7a5200]">
                  <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                  Your location is rough (about {formatDistance(point.accuracy)}), so distances may be off.
                </p>
              )}
            </section>

            <div className="mt-4 flex min-h-8 items-center">
              <p aria-live="polite" className="text-sm text-text-muted">
                {summary}
              </p>
            </div>

            <section aria-label="Buildings near you" className="mt-3 min-h-[40vh]">
              {listStatus === 'loading' && (
                <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading buildings">
                  {Array.from({ length: 4 }, (_, index) => (
                    <BuildingCardSkeleton key={index} />
                  ))}
                </div>
              )}

              {listStatus === 'error' && (
                <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
                  <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
                  <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the buildings</h2>
                  <p className="mt-1 max-w-md text-sm text-text-muted">{listError}</p>
                  <button type="button" onClick={reload} className={`${secondaryButton} mt-5`}>
                    <RotateCcw size={15} aria-hidden="true" />
                    Try again
                  </button>
                </div>
              )}

              {listReady && buildings.length === 0 && (
                <div className="lp-card flex flex-col items-center p-10 text-center">
                  <Building2 size={32} aria-hidden="true" className="text-deep-teal" />
                  <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">No buildings yet</h2>
                  <p className="mt-1 max-w-md text-sm text-text-muted">Run npm run db:reset to seed the campus buildings.</p>
                </div>
              )}

              {listReady && buildings.length > 0 && nearby.length === 0 && (
                <div className="lp-card flex flex-col items-center p-10 text-center">
                  <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
                  <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                    No building within {formatDistance(radius)}
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-text-muted">
                    {closest
                      ? `The closest building is ${closest.building.name}, about ${formatDistance(closest.meters)} away.`
                      : 'Try a larger distance.'}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    {radius < MAX_RADIUS && (
                      <button type="button" onClick={() => setRadius(MAX_RADIUS)} className={primaryButton}>
                        Widen to {formatDistance(MAX_RADIUS)}
                      </button>
                    )}
                    <Link to="/map/buildings" className={`${secondaryButton} h-11`}>
                      <Building2 size={16} aria-hidden="true" />
                      Building list
                    </Link>
                  </div>
                </div>
              )}

              {listReady && nearby.length > 0 && (
                <div className="grid items-start gap-4 md:grid-cols-2">
                  {nearby.map((item, index) => (
                    <NearbyCard key={item.building.id} item={item} index={index} />
                  ))}
                </div>
              )}
            </section>

            <p className="mt-6 flex items-start gap-2 text-xs text-text-muted">
              <ArrowRight size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
              The counts are feedback posts for now. Open issue counts appear here once similar posts are grouped into
              issues.
            </p>
          </>
        )}
      </div>
    </main>
  )
}