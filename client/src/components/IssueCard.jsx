import { Link } from 'react-router-dom'
import { ArrowRight, CircleCheck, MapPin } from 'lucide-react'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import { TREND_STYLES, formatDuration } from '../lib/issues.js'
import StatusBadge from './StatusBadge.jsx'
import SentimentChip from './SentimentChip.jsx'
import IssueMeToo from './IssueMeToo.jsx'

// One issue in the list. onMeToo is passed in by the page.
export default function IssueCard({ issue, index = 0, onMeToo }) {
  const category = CATEGORY_BY_VALUE[issue.category] || CATEGORY_BY_VALUE.other
  const CategoryIcon = category.icon

  const trend = TREND_STYLES[issue.stats.trend] || TREND_STYLES.flat
  const TrendIcon = trend.icon

  return (
    <article className="lp-card feed-card feed-card-in p-5" style={{ '--i': index % 12 }}>
      <header className="flex flex-wrap items-center gap-2">
        <StatusBadge status={issue.status} />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <CategoryIcon size={14} aria-hidden="true" />
          {category.label}
        </span>
        <SentimentChip sentiment={issue.stats.sentiment} className="ml-auto" />
      </header>

      <h2 className="mt-3 wrap-break-word font-heading text-lg font-bold leading-snug text-ink-teal">
        <Link
          to={`/issues/${issue.id}`}
          className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
        >
          {issue.title}
        </Link>
      </h2>

      <p className="mt-2 flex items-center gap-1.5 text-sm text-text-muted">
        <MapPin size={15} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 wrap-break-word">{issue.building ? issue.building.name : issue.target}</span>
      </p>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Reports</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-text-main">{issue.stats.reports}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">First</dt>
          <dd className="mt-0.5 text-text-main">
            <time dateTime={issue.stats.firstReportedAt} title={formatDateTime(issue.stats.firstReportedAt)}>
              {timeAgo(issue.stats.firstReportedAt)}
            </time>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Trend</dt>
          <dd
            className="mt-0.5 inline-flex items-center gap-1 font-semibold"
            style={{ color: trend.text }}
            title={`${issue.stats.thisWeek} this week, ${issue.stats.lastWeek} last week`}
          >
            <TrendIcon size={14} aria-hidden="true" />
            {trend.label}
          </dd>
        </div>
      </dl>
        {issue.timeline && (issue.timeline.responseTimeMs !== null || issue.timeline.resolutionTimeMs !== null) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
          {issue.timeline.responseTimeMs !== null && (
            <span>
              Acknowledged after{' '}
              <span className="font-semibold text-text-main">{formatDuration(issue.timeline.responseTimeMs)}</span>
            </span>
          )}
          {issue.timeline.resolutionTimeMs !== null && (
            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: '#00694d' }}>
              <CircleCheck size={13} aria-hidden="true" />
              Fixed in {formatDuration(issue.timeline.resolutionTimeMs)}
            </span>
          )}
        </p>
      )}
      <footer className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#efe9db] pt-3">
        <IssueMeToo issue={issue} onMeToo={onMeToo} />

        <Link
          to={`/issues/${issue.id}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
        >
          View issue
          <span className="sr-only"> {issue.title}</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </footer>
    </article>
  )
}