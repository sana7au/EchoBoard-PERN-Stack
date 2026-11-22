import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CircleAlert, Clock, MessageSquareText, RotateCcw, TriangleAlert, X } from 'lucide-react'
import { CATEGORY_BY_VALUE, timeAgo } from '../lib/feed.js'
import { countActive, describeFilters, feedHref } from '../lib/mapFilters.js'
import { useBuildingSummary } from '../lib/useBuildingSummary.js'
import SentimentChip from './SentimentChip.jsx'
import SentimentBars from './SentimentBars.jsx'
import { Skeleton } from './Skeleton.jsx'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// The details of the selected building. It sits in the side panel on desktop and in the bottom sheet on mobile.
//   buildingId  the selected building
//   nameHint    its name from the pin, shown until the summary has loaded
//   filters     the map filters, so the numbers here follow the pins
//   onClose     closes the panel
export default function BuildingPanel({ buildingId, nameHint, filters, onClose }) {
  const headingRef = useRef(null)
  const { data, status, error, reload } = useBuildingSummary({ buildingId, filters })

  // A new building moves focus to the panel (keyboard and screen reader users land on it)
  useEffect(() => {
    if (headingRef.current) headingRef.current.focus({ preventScroll: true })
  }, [buildingId])

  const labels = describeFilters(filters)
  const filtered = countActive(filters) > 0
  const datesOn = Boolean(filters.from || filters.to || filters.status)

  const building = data ? data.building : null
  const stats = building ? building.stats : null
  const refreshing = status === 'refreshing'

  return (
    <div>
      <header className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist text-deep-teal">
          <Building2 size={20} aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="wrap-break-word font-heading text-xl font-bold leading-snug text-ink-teal outline-none"
          >
            {building ? building.name : nameHint || 'Building'}
          </h2>
          {building && (
            <p className="text-xs text-text-muted">
              Code {building.code} · {building.department ? building.department.name : 'Shared by all departments'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close building details"
          className="rounded-full p-2 text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      {status === 'loading' && (
        <div role="status" aria-label="Loading building details" className="mt-5 space-y-3">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" onClick={reload} className={`${secondaryButton} px-4 py-1.5`}>
            <RotateCcw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {data && (
        <div aria-busy={refreshing} className={`mt-5 space-y-5 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}>
          {filtered && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Filters on</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {labels.map((label) => (
                  <li key={label} className="rounded-full bg-vanilla px-2.5 py-1 text-xs font-semibold text-ink-teal">
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <p aria-live="polite" className="flex items-baseline gap-2">
              <span className="font-heading text-4xl font-bold tabular-nums text-ink-teal">{stats.posts}</span>
              <span className="text-sm text-text-muted">
                {filtered ? 'matching' : ''} feedback {stats.posts === 1 ? 'post' : 'posts'}
              </span>
            </p>

            {stats.posts === 0 ? (
              <p className="mt-2 text-sm text-text-muted">
                {filtered ? 'No feedback at this building matches the filters.' : 'No feedback for this building yet.'}
              </p>
            ) : (
              <div className="mt-3">
                <SentimentBars stats={stats} />
              </div>
            )}
          </div>

          <dl className="grid gap-3">
            <div className="rounded-xl bg-mist p-3">
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                <TriangleAlert size={13} aria-hidden="true" />
                Most common complaint
              </dt>
              <dd className="mt-1 wrap-break-word text-sm text-text-main">
                {data.topComplaint ? (
                  <>
                    <span className="font-semibold text-ink-teal">{data.topComplaint.target}</span>
                    <span className="text-text-muted">
                      {' '}
                      ({data.topComplaint.reports} negative {data.topComplaint.reports === 1 ? 'post' : 'posts'})
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">No negative feedback{filtered ? ' with these filters' : ' yet'}</span>
                )}
              </dd>
            </div>

            <div className="rounded-xl bg-mist p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Busiest category</dt>
              <dd className="mt-1 text-sm text-text-main">
                {data.topCategory ? (
                  <>
                    <span className="font-semibold text-ink-teal">
                      {(CATEGORY_BY_VALUE[data.topCategory.category] || CATEGORY_BY_VALUE.other).label}
                    </span>
                    <span className="text-text-muted">
                      {' '}
                      ({data.topCategory.posts} {data.topCategory.posts === 1 ? 'post' : 'posts'})
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">Nothing yet</span>
                )}
              </dd>
            </div>

              <div className="rounded-xl bg-mist p-3">
               <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                <Clock size={13} aria-hidden="true" />
                Open and resolved issues
              </dt>
              <dd className="mt-1 text-sm text-text-main">
                <span className="font-semibold tabular-nums text-ink-teal">{data.issues ? data.issues.open : 0}</span> open
                <span className="text-text-muted"> · </span>
                <span className="font-semibold tabular-nums text-ink-teal">{data.issues ? data.issues.resolved : 0}</span> resolved
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Latest feedback</h3>

            {data.recent.length === 0 ? (
              <p className="mt-2 text-sm text-text-muted">Nothing to show here.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[#efe9db] rounded-xl border border-[#e7e1d3] bg-white">
                {data.recent.map((post) => (
                  <li key={post.id}>
                    <Link
                      to={`/feedback?post=${post.id}`}
                      className="block p-3 transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-deep-teal"
                    >
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</span>
                        <SentimentChip sentiment={post.sentiment} />
                        <span className="ml-auto text-xs text-text-muted">{timeAgo(post.createdAt)}</span>
                      </span>
                      <span className="mt-1 block wrap-break-word text-sm text-text-main">
                        {post.snippet}
                        {post.truncated ? '...' : ''}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <Link to={feedHref(buildingId, filters)} className={`${secondaryButton} w-full`}>
              <MessageSquareText size={16} aria-hidden="true" />
              See these in the feed
            </Link>
            {datesOn && (
              <p className="mt-2 text-xs text-text-muted">The feed has no date or status filter, so it can show more posts than this panel.</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}