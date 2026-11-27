import { CircleAlert, CircleCheck, Clock, ListChecks, MessageSquareText, RotateCcw, TrendingUp, Wrench } from 'lucide-react'
import { formatScore } from '../lib/heatmap.js'
import { formatDuration } from '../lib/issues.js'
import SentimentChip from './SentimentChip.jsx'
import { Skeleton } from './Skeleton.jsx'

// The same thresholds as the server (utils/analytics.js)
function sentimentOf(average) {
  if (average >= 0.2) return 'positive'
  if (average <= -0.2) return 'negative'
  return 'neutral'
}

function readDay(day) {
  return new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

// What the numbers cover. With no dates the summary counts all time.
function rangeText(filters) {
  if (filters.from && filters.to) return `${readDay(filters.from)} to ${readDay(filters.to)}`
  if (filters.from) return `From ${readDay(filters.from)}`
  if (filters.to) return `Until ${readDay(filters.to)}`
  return 'All time'
}

function KpiCard({ icon: Icon, label, value, sub, children }) {
  return (
    <li className="lp-card p-4">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-mist text-deep-teal">
          <Icon size={16} aria-hidden="true" />
        </span>
        {label}
      </p>
      <p className="mt-3 font-heading text-3xl font-bold tabular-nums text-ink-teal">{value}</p>
      {children && <div className="mt-2">{children}</div>}
      <p className="mt-1 text-xs text-text-muted">{sub}</p>
    </li>
  )
}

// The KPI cards of the analytics page (FR18).
//   source   the result of useAnalyticsData('summary', filters)
//   filters  the page filters (only used to say what the numbers cover)
export default function KpiCards({ source, filters }) {
  const { data, status, error, reload } = source
  const refreshing = status === 'refreshing'

  return (
    <section aria-labelledby="kpi-title" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="kpi-title" className="font-heading text-xl font-bold text-ink-teal">
          Key numbers
        </h2>
        <p className="text-sm text-text-muted">{rangeText(filters)}</p>
      </div>

      <div className="mt-3">
        {status === 'loading' && (
          <ul role="status" aria-label="Loading key numbers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <li key={index} className="lp-card p-4">
                <Skeleton className="h-8 w-32" />
                <Skeleton className="mt-4 h-9 w-24" />
                <Skeleton className="mt-3 h-4 w-40" />
              </li>
            ))}
          </ul>
        )}

        {status === 'error' && (
          <div role="alert" className="lp-card flex flex-wrap items-center gap-3 p-4 text-sm text-[#a84300]">
            <CircleAlert size={18} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 flex-1">Could not load the key numbers. {error}</span>
            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-deep-teal bg-white px-4 py-1.5 font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        {data && status !== 'error' && (
          <ul
            aria-busy={refreshing}
            className={`grid gap-4 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-3 ${
              refreshing ? 'opacity-50' : 'opacity-100'
            }`}
          >
            <KpiCard
              icon={MessageSquareText}
              label="Total feedback"
              value={data.feedback.total}
              sub={`${data.feedback.positive} positive, ${data.feedback.neutral} neutral, ${data.feedback.negative} negative`}
            />

            <KpiCard
              icon={TrendingUp}
              label="Average sentiment"
              value={
                data.feedback.small ? 'Hidden' : data.feedback.avgSentiment === null ? '-' : formatScore(data.feedback.avgSentiment)
              }
              sub={
                data.feedback.small
                  ? `Fewer than ${data.minGroupSize} posts, so the average is hidden`
                  : data.feedback.total === 0
                    ? 'No feedback in this range'
                    : 'Stars and words blended, from -1 to +1'
              }
            >
              {!data.feedback.small && data.feedback.avgSentiment !== null && (
                <SentimentChip sentiment={sentimentOf(data.feedback.avgSentiment)} />
              )}
            </KpiCard>

            <KpiCard
              icon={ListChecks}
              label="Open issues"
              value={data.issues.active}
              sub={`${data.issues.byStatus.open} open, ${data.issues.byStatus.acknowledged} acknowledged, ${data.issues.byStatus.in_progress} in progress`}
            />

            <KpiCard
              icon={CircleCheck}
              label="Resolution rate"
              value={data.issues.resolutionRate === null ? '-' : `${data.issues.resolutionRate}%`}
              sub={
                data.issues.total === 0
                  ? 'No issues in this range'
                  : `${data.issues.resolved} of ${data.issues.total} ${data.issues.total === 1 ? 'issue' : 'issues'} resolved`
              }
            />

            <KpiCard
              icon={Clock}
              label="Average response time"
              value={data.response.averageResponseMs === null ? 'None yet' : formatDuration(data.response.averageResponseMs)}
              sub={
                data.response.acknowledgedIssues === 0
                  ? 'No issue has been acknowledged yet'
                  : `First report to acknowledged, across ${data.response.acknowledgedIssues} ${
                      data.response.acknowledgedIssues === 1 ? 'issue' : 'issues'
                    }`
              }
            />

            <KpiCard
              icon={Wrench}
              label="Average resolution time"
              value={data.response.averageResolutionMs === null ? 'None yet' : formatDuration(data.response.averageResolutionMs)}
              sub={
                data.response.resolvedIssues === 0
                  ? 'No issue has been resolved yet'
                  : `First report to resolved, across ${data.response.resolvedIssues} ${
                      data.response.resolvedIssues === 1 ? 'issue' : 'issues'
                    }`
              }
            />
          </ul>
        )}
      </div>
    </section>
  )
}