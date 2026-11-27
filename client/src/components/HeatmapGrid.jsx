import { useState } from 'react'
import { SENTIMENT_BY_VALUE } from '../lib/feed.js'
import { cellKey, cellStyle, formatScore, formatWeekRange, formatWeekShort } from '../lib/heatmap.js'
import SentimentChip from './SentimentChip.jsx'

const cellBase = 'hm-cell flex h-12 min-w-14 items-center justify-center gap-1 rounded-lg px-1 text-xs font-bold'

// The department by week grid.
//   data        the answer of GET /api/staff/analytics/heatmap
//   selected    the key of the open cell (or '')
//   onSelect    called with { departmentId, departmentName, weekStart } when a cell with posts is chosen
// Color is never the only signal: every colored cell shows an icon and the number, hidden cells say n<5.
export default function HeatmapGrid({ data, selected, onSelect }) {
  const [tip, setTip] = useState(null)

  const showTip = (event, row, cell) => {
    const rect = event.currentTarget.getBoundingClientRect()
    // Keep the tooltip inside the screen
    const left = Math.min(Math.max(rect.left + rect.width / 2, 140), window.innerWidth - 140)

    setTip({ left, top: rect.top, row, cell })
  }

  const hideTip = () => setTip(null)

  const renderCell = (row, cell) => {
    const hover = {
      onPointerEnter: (event) => showTip(event, row, cell),
      onPointerLeave: hideTip,
      onFocus: (event) => showTip(event, row, cell),
      onBlur: hideTip
    }

    const place = `${row.name}, week of ${formatWeekShort(cell.weekStart)}`

    // Hidden cell: fewer than the minimum group size
    if (cell.small) {
      return (
        <span
          role="img"
          tabIndex={0}
          aria-label={`${place}. Hidden, fewer than ${data.minGroupSize} posts.`}
          className={`${cellBase} hm-striped focus-visible:outline-2 focus-visible:outline-deep-teal`}
          {...hover}
        >
          {`n<${data.minGroupSize}`}
        </span>
      )
    }

    // Nothing posted that week
    if (!cell.posts) {
      return (
        <span
          role="img"
          tabIndex={0}
          aria-label={`${place}. No feedback.`}
          className={`${cellBase} bg-off-white font-normal text-text-muted focus-visible:outline-2 focus-visible:outline-deep-teal`}
          {...hover}
        >
          -
        </span>
      )
    }

    const Icon = SENTIMENT_BY_VALUE[cell.sentiment].icon
    const isSelected = selected === cellKey(row.id, cell.weekStart)

    return (
      <button
        type="button"
        aria-label={`${place}. Average ${SENTIMENT_BY_VALUE[cell.sentiment].label.toLowerCase()}, ${formatScore(
          cell.avgSentiment
        )}, from ${cell.posts} ${cell.posts === 1 ? 'post' : 'posts'}. Open the posts.`}
        onClick={() => {
          hideTip()
          onSelect({ departmentId: row.id, departmentName: row.name, weekStart: cell.weekStart })
        }}
        style={cellStyle(cell.avgSentiment)}
        className={`${cellBase} w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-teal ${
          isSelected ? 'outline-2 outline-offset-1 outline-ink-teal' : ''
        }`}
        {...hover}
      >
        <Icon size={13} aria-hidden="true" />
        {formatScore(cell.avgSentiment)}
      </button>
    )
  }

  return (
    <div>
      {/* The grid scrolls sideways on a phone. The department names stay in view. */}
      <div onScroll={hideTip} className="overflow-x-auto rounded-2xl border border-[#e7e1d3] bg-white">
        <table className="w-full border-separate border-spacing-1 p-2">
          <caption className="sr-only">
            Average sentiment by department (rows) and week (columns). Weeks start on Monday.
          </caption>

          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-36 bg-white px-2 py-1 text-left text-xs font-semibold uppercase tracking-wide text-text-muted"
              >
                Department
              </th>
              {data.weeks.map((week) => (
                <th key={week} scope="col" className="min-w-14 px-1 py-1 text-center text-xs font-semibold text-text-muted">
                  {formatWeekShort(week)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id || 'none'}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-white px-2 py-1 text-left text-sm font-semibold text-ink-teal"
                >
                  {row.name}
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.weekStart} className="p-0 align-middle">
                    {renderCell(row, cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-60 w-64 rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm shadow-xl"
          style={{ left: tip.left, top: tip.top - 8, transform: 'translate(-50%, -100%)' }}
        >
          <p className="font-semibold text-ink-teal">{tip.row.name}</p>
          <p className="text-xs text-text-muted">{formatWeekRange(tip.cell.weekStart)}</p>

          {tip.cell.small && (
            <p className="mt-2 text-xs text-text-main">
              Fewer than {data.minGroupSize} posts. Hidden so a small group cannot be identified.
            </p>
          )}

          {!tip.cell.small && !tip.cell.posts && <p className="mt-2 text-xs text-text-main">No feedback this week.</p>}

          {!tip.cell.small && tip.cell.posts > 0 && (
            <div className="mt-2 space-y-1.5">
              <p className="text-xs text-text-main">
                <span className="font-semibold tabular-nums">{tip.cell.posts}</span>{' '}
                {tip.cell.posts === 1 ? 'post' : 'posts'}, average{' '}
                <span className="font-semibold tabular-nums">{formatScore(tip.cell.avgSentiment)}</span>
              </p>
              <SentimentChip sentiment={tip.cell.sentiment} />
              <p className="text-xs text-text-muted">Click to see the posts.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}