import { CircleAlert, RotateCcw, SearchX } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { formatScore, formatWeekRange, formatWeekShort } from '../lib/heatmap.js'
import { Skeleton } from './Skeleton.jsx'

// The colorblind-safe palette of the plan (Section 5.1)
const COLORS = {
  positive: '#009E73',
  neutral: '#8C8573',
  negative: '#D55E00',
  inProgress: '#E69F00',
  acknowledged: '#0072B2',
  teal: '#0F766E'
}

const AXIS_TICK = { fontSize: 12, fill: '#5b6f6c' }
const GRID_COLOR = '#efe9db'
const TOOLTIP_STYLE = { borderRadius: 12, border: '1px solid #e7e1d3', fontSize: 13 }
const LEGEND_STYLE = { fontSize: 13 }

const weekLabel = (value) => `Week of ${formatWeekRange(value)}`

function shorten(text) {
  return text.length > 20 ? `${text.slice(0, 19)}...` : text
}

// ---------------------------------------------------------------
// The shell of every chart: title, loading, error, empty state, the chart, and a table for people who prefer it.
//   source   the result of useAnalyticsData (data, status, error, reload)
//   empty    true when there is nothing to draw (emptyText says why)
//   table    { columns: [{ key, label }], rows: [{ ... }] } shown inside "View as table"
// ---------------------------------------------------------------
function ChartCard({ id, title, description, source, empty, emptyText, height = 288, note, table, children }) {
  const { data, status, error, reload } = source
  const refreshing = status === 'refreshing'

  return (
    <section aria-labelledby={`${id}-title`} className="lp-card p-4 sm:p-5">
      <h3 id={`${id}-title`} className="font-heading text-lg font-bold text-ink-teal">
        {title}
      </h3>
      <p className="mt-1 text-sm text-text-muted">{description}</p>

      <div className="mt-4">
        {status === 'loading' && (
          <div role="status" aria-label={`Loading ${title}`}>
            <Skeleton className="h-72 w-full" />
          </div>
        )}

        {status === 'error' && (
          <div role="alert" className="flex flex-col items-center p-6 text-center">
            <CircleAlert size={28} aria-hidden="true" className="text-[#D55E00]" />
            <p className="mt-2 max-w-md text-sm text-text-muted">{error}</p>
            <button
              type="button"
              onClick={reload}
              className="mt-4 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
            >
              <RotateCcw size={15} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        {data && status !== 'error' && (
          <div aria-busy={refreshing} className={`transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}>
            {empty ? (
              <div className="flex h-72 flex-col items-center justify-center rounded-2xl bg-mist p-6 text-center">
                <SearchX size={28} aria-hidden="true" className="text-deep-teal" />
                <p className="mt-2 max-w-sm text-sm font-semibold text-ink-teal">{emptyText}</p>
              </div>
            ) : (
              <>
                <figure aria-label={title} className="w-full" style={{ height }}>
                  {children}
                </figure>

                {note && <p className="mt-2 text-xs text-text-muted">{note}</p>}

                {table && (
                  <details className="mt-3 text-sm">
                    <summary className="w-fit cursor-pointer rounded font-semibold text-deep-teal focus-visible:outline-2 focus-visible:outline-deep-teal">
                      View as table
                    </summary>
                    <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-[#e7e1d3]">
                      <table className="w-full text-left text-xs">
                        <caption className="sr-only">{title}</caption>
                        <thead className="sticky top-0 bg-mist text-text-muted">
                          <tr>
                            {table.columns.map((column) => (
                              <th key={column.key} scope="col" className="px-3 py-2 font-semibold">
                                {column.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, index) => (
                            <tr key={index} className="border-t border-[#efe9db]">
                              {table.columns.map((column) => (
                                <td key={column.key} className="px-3 py-1.5 tabular-nums text-text-main">
                                  {row[column.key]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

// Reduced motion turns the chart animation off
function useAnimate() {
  return !useMediaQuery('(prefers-reduced-motion: reduce)')
}

// ---------------------------------------------------------------
// Feedback per week, split by sentiment (the weekly trend chart, FR18)
// ---------------------------------------------------------------
export function FeedbackTrendChart({ source }) {
  const animate = useAnimate()
  const weeks = source.data ? source.data.weeks : []

  return (
    <ChartCard
      id="chart-feedback"
      title="Feedback per week"
      description="How many posts students wrote each week, split by sentiment."
      source={source}
      empty={weeks.every((week) => week.posts === 0)}
      emptyText="No feedback in this range"
      table={{
        columns: [
          { key: 'week', label: 'Week of' },
          { key: 'posts', label: 'Posts' },
          { key: 'positive', label: 'Positive' },
          { key: 'neutral', label: 'Neutral' },
          { key: 'negative', label: 'Negative' }
        ],
        rows: weeks.map((week) => ({
          week: formatWeekShort(week.weekStart),
          posts: week.posts,
          positive: week.positive,
          neutral: week.neutral,
          negative: week.negative
        }))
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={weeks} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="weekStart" tickFormatter={formatWeekShort} tick={AXIS_TICK} minTickGap={16} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} />
          <Tooltip labelFormatter={weekLabel} cursor={{ fill: '#e6f6f4' }} contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={LEGEND_STYLE} />
          <Bar dataKey="positive" name="Positive" stackId="sentiment" fill={COLORS.positive} isAnimationActive={animate} />
          <Bar dataKey="neutral" name="Neutral" stackId="sentiment" fill={COLORS.neutral} isAnimationActive={animate} />
          <Bar dataKey="negative" name="Negative" stackId="sentiment" fill={COLORS.negative} isAnimationActive={animate} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

// ---------------------------------------------------------------
// Average sentiment per week. A week with fewer than MIN_GROUP_SIZE posts has no average (a gap in the line).
// ---------------------------------------------------------------
export function SentimentTrendChart({ source }) {
  const animate = useAnimate()
  const weeks = source.data ? source.data.weeks : []
  const minGroupSize = source.data ? source.data.minGroupSize : 5

  return (
    <ChartCard
      id="chart-sentiment"
      title="Average sentiment per week"
      description="Above 0 is positive, below 0 is negative."
      source={source}
      empty={weeks.every((week) => week.avgSentiment === null)}
      emptyText={`No week has ${minGroupSize} or more posts yet, so no average can be shown`}
      note={`A week with fewer than ${minGroupSize} posts has no average, so the line has a gap there.`}
      table={{
        columns: [
          { key: 'week', label: 'Week of' },
          { key: 'posts', label: 'Posts' },
          { key: 'average', label: 'Average sentiment' }
        ],
        rows: weeks.map((week) => ({
          week: formatWeekShort(week.weekStart),
          posts: week.posts,
          average: week.small ? 'Hidden' : week.avgSentiment === null ? '-' : formatScore(week.avgSentiment)
        }))
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={weeks} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="weekStart" tickFormatter={formatWeekShort} tick={AXIS_TICK} minTickGap={16} />
          <YAxis domain={[-1, 1]} ticks={[-1, -0.5, 0, 0.5, 1]} tickFormatter={formatScore} tick={AXIS_TICK} />
          <ReferenceLine y={0} stroke="#8C8573" strokeDasharray="4 4" />
          <Tooltip
            labelFormatter={weekLabel}
            formatter={(value) => [formatScore(value), 'Average sentiment']}
            contentStyle={TOOLTIP_STYLE}
          />
          <Line
            type="monotone"
            dataKey="avgSentiment"
            name="Average sentiment"
            stroke={COLORS.teal}
            strokeWidth={3}
            dot={{ r: 4, fill: COLORS.teal }}
            activeDot={{ r: 6 }}
            connectNulls={false}
            isAnimationActive={animate}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

// ---------------------------------------------------------------
// New issues and resolved issues per week (is the university keeping up?)
// ---------------------------------------------------------------
export function IssueFlowChart({ source }) {
  const animate = useAnimate()
  const weeks = source.data ? source.data.weeks : []

  return (
    <ChartCard
      id="chart-flow"
      title="New and resolved issues per week"
      description="Issues that appeared each week, against issues that were fixed."
      source={source}
      empty={weeks.every((week) => week.newIssues === 0 && week.resolvedIssues === 0)}
      emptyText="No issues appeared or were resolved in this range"
      table={{
        columns: [
          { key: 'week', label: 'Week of' },
          { key: 'created', label: 'New issues' },
          { key: 'resolved', label: 'Resolved issues' }
        ],
        rows: weeks.map((week) => ({
          week: formatWeekShort(week.weekStart),
          created: week.newIssues,
          resolved: week.resolvedIssues
        }))
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={weeks} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="weekStart" tickFormatter={formatWeekShort} tick={AXIS_TICK} minTickGap={16} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} />
          <Tooltip labelFormatter={weekLabel} contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={LEGEND_STYLE} iconType="plainline" />
          <Line
            type="monotone"
            dataKey="newIssues"
            name="New issues"
            stroke={COLORS.acknowledged}
            strokeWidth={3}
            dot={{ r: 4, fill: COLORS.acknowledged }}
            isAnimationActive={animate}
          />
          {/* Dashed, so the two lines differ without color */}
          <Line
            type="monotone"
            dataKey="resolvedIssues"
            name="Resolved issues"
            stroke={COLORS.positive}
            strokeWidth={3}
            strokeDasharray="6 4"
            dot={{ r: 4, fill: COLORS.positive }}
            isAnimationActive={animate}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

// ---------------------------------------------------------------
// Issues by department: how many are still open and how many are resolved
// ---------------------------------------------------------------
export function DepartmentChart({ source }) {
  const animate = useAnimate()

  const rows = source.data
    ? source.data.departments
        .filter((department) => department.issues > 0)
        .map((department) => ({
          name: department.name,
          active: department.active,
          resolved: department.resolved,
          issues: department.issues,
          rate: department.resolutionRate,
          posts: department.posts
        }))
    : []

  // Every department gets its own row, so the chart grows with the number of rows
  const height = Math.max(240, rows.length * 48 + 70)

  return (
    <ChartCard
      id="chart-departments"
      title="Issues by department"
      description="Unresolved and resolved issues for each department."
      source={source}
      empty={rows.length === 0}
      emptyText="No issues in this range"
      height={height}
      table={{
        columns: [
          { key: 'name', label: 'Department' },
          { key: 'issues', label: 'Issues' },
          { key: 'active', label: 'Not resolved' },
          { key: 'resolved', label: 'Resolved' },
          { key: 'rate', label: 'Resolution rate' },
          { key: 'posts', label: 'Feedback posts' }
        ],
        rows: rows.map((row) => ({ ...row, rate: row.rate === null ? '-' : `${row.rate}%` }))
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} />
          <YAxis type="category" dataKey="name" width={130} tickFormatter={shorten} tick={AXIS_TICK} />
          <Tooltip cursor={{ fill: '#e6f6f4' }} contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={LEGEND_STYLE} />
          <Bar dataKey="active" name="Not resolved" stackId="issues" fill={COLORS.inProgress} isAnimationActive={animate} />
          <Bar dataKey="resolved" name="Resolved" stackId="issues" fill={COLORS.positive} isAnimationActive={animate} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}