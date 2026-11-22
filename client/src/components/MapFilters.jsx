import { Eraser, SlidersHorizontal } from 'lucide-react'
import { CATEGORIES, SENTIMENTS } from '../lib/feed.js'
import { STATUS_OPTIONS, countActive, daysAgoDate, toLocalDate } from '../lib/mapFilters.js'

const selectClass =
  'h-11 w-full rounded-xl border border-[#e7e1d3] bg-white px-3 text-sm text-text-main focus:border-deep-teal focus:outline-2 focus:outline-bright-teal disabled:cursor-not-allowed disabled:bg-off-white disabled:text-text-muted'

const labelClass = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-text-muted'

const presetBase =
  'rounded-full border px-3 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

function Preset({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`${presetBase} ${
        active
          ? 'border-deep-teal bg-deep-teal text-white'
          : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
      }`}
    >
      {children}
    </button>
  )
}

// The filter bar of the campus map.
//   filters   { category, sentiment, from, to } as the page uses them
//   onChange  called with the changed fields, for example { category: 'facility' }
//   onClear   removes every filter
export default function MapFilters({ filters, onChange, onClear }) {
  const active = countActive(filters)
  const today = toLocalDate(Date.now())

  // A start after the end (or an end before the start) moves the other date too, so the range is never backwards
  const changeFrom = (value) => {
    onChange(value && filters.to && value > filters.to ? { from: value, to: value } : { from: value })
  }

  const changeTo = (value) => {
    onChange(value && filters.from && value < filters.from ? { from: value, to: value } : { to: value })
  }

  const noDates = !filters.from && !filters.to

  return (
    <section aria-labelledby="map-filters-title" className="lp-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="map-filters-title" className="flex items-center gap-2 font-heading text-lg font-bold text-ink-teal">
          <SlidersHorizontal size={18} aria-hidden="true" className="text-deep-teal" />
          Filters
        </h2>

        {active > 0 && (
          <span className="rounded-full bg-deep-teal px-2.5 py-0.5 text-xs font-bold text-white">
            {active}
            <span className="sr-only"> {active === 1 ? 'filter' : 'filters'} on</span>
          </span>
        )}

        {active > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
          >
            <Eraser size={15} aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="map-category" className={labelClass}>
            Category
          </label>
          <select
            id="map-category"
            value={filters.category}
            onChange={(event) => onChange({ category: event.target.value })}
            className={selectClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="map-sentiment" className={labelClass}>
            Sentiment
          </label>
          <select
            id="map-sentiment"
            value={filters.sentiment}
            onChange={(event) => onChange({ sentiment: event.target.value })}
            className={selectClass}
          >
            <option value="">Any sentiment</option>
            {SENTIMENTS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

             <div>
          <label htmlFor="map-status" className={labelClass}>
            Issue status
          </label>
          <select
            id="map-status"
            value={filters.status}
            onChange={(event) => onChange({ status: event.target.value })}
            className={selectClass}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-text-muted">Only feedback that belongs to an issue with this status.</p>
        </div>
      </div>

      <div className="mt-4">
        <p className={labelClass}>Date posted</p>

        <div className="flex flex-wrap items-center gap-2">
          <Preset active={noDates} onClick={() => onChange({ from: '', to: '' })}>
            All time
          </Preset>
          <Preset
            active={!filters.to && filters.from === daysAgoDate(7)}
            onClick={() => onChange({ from: daysAgoDate(7), to: '' })}
          >
            Last 7 days
          </Preset>
          <Preset
            active={!filters.to && filters.from === daysAgoDate(30)}
            onClick={() => onChange({ from: daysAgoDate(30), to: '' })}
          >
            Last 30 days
          </Preset>
        </div>

        <div className="mt-3 grid gap-3 sm:max-w-md sm:grid-cols-2">
          <div>
            <label htmlFor="map-from" className="mb-1 block text-xs font-medium text-text-muted">
              From
            </label>
            <input
              id="map-from"
              type="date"
              value={filters.from}
              max={today}
              onChange={(event) => changeFrom(event.target.value)}
              className={selectClass}
            />
          </div>
          <div>
            <label htmlFor="map-to" className="mb-1 block text-xs font-medium text-text-muted">
              To
            </label>
            <input
              id="map-to"
              type="date"
              value={filters.to}
              max={today}
              onChange={(event) => changeTo(event.target.value)}
              className={selectClass}
            />
          </div>
        </div>
      </div>
    </section>
  )
}