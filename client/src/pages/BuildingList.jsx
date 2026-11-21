import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ChevronDown, CircleAlert, Landmark, MapPin, RotateCcw, Search, SearchX, X } from 'lucide-react'
import { useBuildingList } from '../lib/useBuildingList.js'
import SentimentChip from '../components/SentimentChip.jsx'
import BuildingSummary from '../components/BuildingSummary.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const SORTS = [
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'posts', label: 'Most feedback' },
  { value: 'negative', label: 'Most negative feedback' }
]

function sortBuildings(list, sort) {
  const copy = [...list]

  if (sort === 'posts') {
    copy.sort((a, b) => b.stats.posts - a.stats.posts || a.name.localeCompare(b.name))
  } else if (sort === 'negative') {
    copy.sort((a, b) => b.stats.negative - a.stats.negative || a.name.localeCompare(b.name))
  } else {
    copy.sort((a, b) => a.name.localeCompare(b.name))
  }

  return copy
}

function BuildingCard({ building, open, onToggle }) {
  const panelId = `building-panel-${building.id}`
  const { stats } = building

  return (
    <article className="lp-card p-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist text-deep-teal">
          <Building2 size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word font-heading text-lg font-bold leading-snug text-ink-teal">{building.name}</h2>
          <p className="text-xs text-text-muted">Code {building.code}</p>
        </div>
      </header>

      <p className="mt-3 flex items-center gap-1.5 text-sm text-text-muted">
        <Landmark size={15} aria-hidden="true" className="shrink-0" />
        {building.department ? building.department.name : 'Shared by all departments'}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#efe9db] pt-3">
        <span className="text-sm text-text-main">
          <span className="font-semibold tabular-nums">{stats.posts}</span>{' '}
          <span className="text-text-muted">{stats.posts === 1 ? 'feedback post' : 'feedback posts'}</span>
        </span>

        {stats.posts > 0 ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <SentimentChip sentiment={stats.sentiment} />
              <span className="text-xs text-text-muted">on average</span>
            </span>
            <span className="text-sm text-text-muted">
              <span className="font-semibold tabular-nums text-text-main">{stats.negative}</span> negative
            </span>
          </>
        ) : (
          <span className="text-sm text-text-muted">No feedback yet</span>
        )}

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border-2 border-deep-teal bg-white px-4 py-1.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
        >
          {open ? 'Hide details' : 'Details'}
          <span className="sr-only"> for {building.name}</span>
          <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && <BuildingSummary building={building} panelId={panelId} />}
    </article>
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
      <div className="mt-5 flex items-center gap-3 border-t border-[#efe9db] pt-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="ml-auto h-8 w-24 rounded-full" />
      </div>
    </div>
  )
}

// The building list page (/map/buildings): every campus building with its feedback numbers.
export default function BuildingList() {
  const { buildings, error, status, reload } = useBuildingList()

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('name')
  const [openId, setOpenId] = useState('')

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase()

    const filtered = text
      ? buildings.filter((building) =>
          [building.name, building.code, building.department ? building.department.name : '']
            .join(' ')
            .toLowerCase()
            .includes(text)
        )
      : buildings

    return sortBuildings(filtered, sort)
  }, [buildings, query, sort])

  const refreshing = status === 'refreshing'

  const summary =
    status === 'loading'
      ? 'Loading buildings...'
      : status === 'error'
        ? ''
        : `Showing ${shown.length} of ${buildings.length} ${buildings.length === 1 ? 'building' : 'buildings'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Campus buildings</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Every building with the feedback students posted about it. Open a building to see what people say.
            </p>
          </div>

          <Link
            to="/map"
            className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
          >
            <MapPin size={16} aria-hidden="true" />
            Issue map
          </Link>
        </header>

        {/* Search and sort */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="building-search" className="sr-only">
              Search buildings
            </label>
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              id="building-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by building or department"
              maxLength={100}
              autoComplete="off"
              className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white pl-11 pr-11 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="sm:w-60">
            <label htmlFor="building-sort" className="sr-only">
              Sort buildings
            </label>
            <select
              id="building-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white px-4 text-sm font-medium text-text-main focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
            >
              {SORTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex h-8 items-center">
          <p aria-live="polite" className="text-sm text-text-muted">
            {refreshing ? 'Updating...' : summary}
          </p>
        </div>

        {/* The list keeps a minimum height, so searching does not make the page jump */}
        <section aria-label="Buildings" className="mt-3 min-h-[50vh]">
          {status === 'loading' && (
            <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading buildings">
              {Array.from({ length: 4 }, (_, index) => (
                <BuildingCardSkeleton key={index} />
              ))}
            </div>
          )}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the buildings</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button
                type="button"
                onClick={reload}
                className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && buildings.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <Building2 size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">No buildings yet</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">Run npm run db:reset to seed the campus buildings.</p>
            </div>
          )}

          {status === 'ready' && buildings.length > 0 && shown.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">No building matches your search</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">Try a different name or clear the search.</p>
            </div>
          )}

          {shown.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`grid items-start gap-4 transition-opacity duration-200 md:grid-cols-2 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {shown.map((building) => (
                <BuildingCard
                  key={building.id}
                  building={building}
                  open={openId === building.id}
                  onToggle={() => setOpenId((current) => (current === building.id ? '' : building.id))}
                />
              ))}
            </div>
          )}
        </section>

        <p className="mt-8 text-xs text-text-muted">
          Building positions are based on OpenStreetMap data (c) OpenStreetMap contributors.
        </p>
      </div>
    </main>
  )
}