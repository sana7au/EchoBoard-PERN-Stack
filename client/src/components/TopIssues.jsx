import { Link } from 'react-router-dom'
import { CircleAlert, MapPin, RotateCcw, SearchX, ThumbsUp } from 'lucide-react'
import StatusBadge from './StatusBadge.jsx'
import SentimentChip from './SentimentChip.jsx'
import { Skeleton } from './Skeleton.jsx'

// The unresolved issues that need attention most (FR18): most reports first, then most me-toos, then the oldest.
//   source   the result of useAnalyticsData('top-issues', filters, 'limit=5')
export default function TopIssues({ source }) {
  const { data, status, error, reload } = source
  const refreshing = status === 'refreshing'

  return (
    <section aria-labelledby="top-issues-title" className="lp-card p-4 sm:p-5">
      <h3 id="top-issues-title" className="font-heading text-lg font-bold text-ink-teal">
        Top unresolved issues
      </h3>
      <p className="mt-1 text-sm text-text-muted">
        The issues that need attention most: most reports first, then most me-toos, then the oldest.
      </p>

      <div className="mt-4">
        {status === 'loading' && (
          <div role="status" aria-label="Loading top issues" className="space-y-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-20 w-full" />
            ))}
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

        {data && status !== 'error' && data.issues.length === 0 && (
          <div className="flex flex-col items-center rounded-2xl bg-mist p-6 text-center">
            <SearchX size={28} aria-hidden="true" className="text-deep-teal" />
            <p className="mt-2 text-sm font-semibold text-ink-teal">No unresolved issues for these filters</p>
          </div>
        )}

        {data && status !== 'error' && data.issues.length > 0 && (
          <ol
            aria-busy={refreshing}
            className={`space-y-3 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
          >
            {data.issues.map((issue, index) => {
              const place = [issue.building ? issue.building.name : null, issue.department ? issue.department.name : null]
                .filter(Boolean)
                .join(' · ')

              return (
                <li key={issue.id} className="flex gap-3 rounded-2xl border border-[#e7e1d3] bg-white p-4">
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mist text-sm font-bold text-ink-teal"
                  >
                    {index + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={issue.status} />
                      <SentimentChip sentiment={issue.sentiment} />
                    </div>

                    <h4 className="mt-2 wrap-break-word text-sm font-bold leading-snug text-ink-teal">
                      <Link
                        to={`/issues/${issue.id}`}
                        className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
                      >
                        {issue.title}
                      </Link>
                    </h4>

                    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                      <span>
                        <span className="font-semibold tabular-nums text-text-main">{issue.reports}</span>{' '}
                        {issue.reports === 1 ? 'report' : 'reports'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp size={12} aria-hidden="true" />
                        <span className="font-semibold tabular-nums text-text-main">{issue.supporters}</span> me too
                      </span>
                      <span>
                        <span className="font-semibold tabular-nums text-text-main">{issue.daysOpen}</span>{' '}
                        {issue.daysOpen === 1 ? 'day' : 'days'} open
                      </span>
                      {place && (
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin size={12} aria-hidden="true" className="shrink-0" />
                          <span className="wrap-break-word">{place}</span>
                        </span>
                      )}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}