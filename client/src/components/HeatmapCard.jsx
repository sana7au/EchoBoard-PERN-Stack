import { useState } from 'react'
import { CircleAlert, LoaderCircle, RotateCcw, SearchX } from 'lucide-react'
import { SENTIMENTS } from '../lib/feed.js'
import { cellKey, formatWeekRange } from '../lib/heatmap.js'
import HeatmapGrid from './HeatmapGrid.jsx'
import HeatmapDrawer from './HeatmapDrawer.jsx'
import { Skeleton } from './Skeleton.jsx'

function Legend({ minGroupSize }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-text-muted">
      <div className="flex items-center gap-2">
        <span>Negative</span>
        <span
          aria-hidden="true"
          className="h-3 w-40 rounded-full border border-[#e7e1d3]"
          style={{ background: 'linear-gradient(90deg, #D55E00, #F6E9C9, #0F766E)' }}
        />
        <span>Positive</span>
      </div>

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {SENTIMENTS.map((item) => {
          const Icon = item.icon

          return (
            <li key={item.value} className="inline-flex items-center gap-1.5">
              <Icon size={14} aria-hidden="true" style={{ color: item.color }} />
              {item.label}
            </li>
          )
        })}
      </ul>

      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="hm-striped inline-block h-4 w-8 rounded" />
        {`n<${minGroupSize}: hidden, too few posts`}
      </span>
    </div>
  )
}

// The heatmap card of the analytics page (FR16): the grid, the legend and the drill-down drawer.
//   heatmap  the result of useHeatmap(filters)
//   filters  the page filters (category and sentiment are passed on to the drawer)
export default function HeatmapCard({ heatmap, filters }) {
  const { data, status, error, reload } = heatmap
  const [cell, setCell] = useState(null)

  const refreshing = status === 'refreshing'
  const hasAny = data ? data.rows.some((row) => row.cells.some((item) => item.small || item.posts > 0)) : false

  return (
    <section aria-labelledby="heatmap-title" className="lp-card mt-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="heatmap-title" className="font-heading text-xl font-bold text-ink-teal">
            Sentiment heatmap
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-text-muted">
            Average feedback sentiment by department and week. Click a colored cell to read the posts behind it. A cell
            with too few posts is hidden, so a small group cannot be identified.
          </p>
        </div>

        {refreshing && (
          <p role="status" className="flex items-center gap-2 text-sm text-text-muted">
            <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />
            Updating...
          </p>
        )}
      </div>

      <div className="mt-5 min-h-48">
        {status === 'loading' && (
          <div role="status" aria-label="Loading the heatmap" className="space-y-2">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        )}

        {status === 'error' && (
          <div role="alert" className="flex flex-col items-center p-8 text-center">
            <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
            <h3 className="mt-3 font-heading text-lg font-bold text-ink-teal">Could not load the heatmap</h3>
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

        {data && status !== 'error' && (
          <div aria-busy={refreshing} className={`transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}>
            {!hasAny && (
              <div className="mb-4 flex flex-col items-center rounded-2xl bg-mist p-6 text-center">
                <SearchX size={28} aria-hidden="true" className="text-deep-teal" />
                <p className="mt-2 text-sm font-semibold text-ink-teal">No feedback matches these filters</p>
                <p className="mt-1 text-xs text-text-muted">Try another date range or remove a filter.</p>
              </div>
            )}

            <HeatmapGrid
              data={data}
              selected={cell ? cellKey(cell.departmentId, cell.weekStart) : ''}
              onSelect={setCell}
            />

            <Legend minGroupSize={data.minGroupSize} />

            <p className="mt-3 text-xs text-text-muted" aria-live="polite">
              {formatWeekRange(data.weeks[0])} up to {formatWeekRange(data.weeks[data.weeks.length - 1]).split(' to ')[1]}.
              Weeks start on Monday.
              {data.hiddenCells > 0 &&
                ` ${data.hiddenCells} ${data.hiddenCells === 1 ? 'cell is' : 'cells are'} hidden because ${
                  data.hiddenCells === 1 ? 'it has' : 'they have'
                } fewer than ${data.minGroupSize} posts.`}
            </p>
          </div>
        )}
      </div>

      {/* A new key for every cell, so the drawer always starts fresh */}
      {cell && (
        <HeatmapDrawer
          key={cellKey(cell.departmentId, cell.weekStart)}
          cell={cell}
          filters={filters}
          onClose={() => setCell(null)}
        />
      )}
    </section>
  )
}