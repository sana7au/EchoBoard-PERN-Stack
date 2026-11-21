import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, ExternalLink, MapPin, RotateCcw, TriangleAlert } from 'lucide-react'
import { api } from '../lib/api.js'
import { CATEGORY_BY_VALUE, SENTIMENTS, timeAgo } from '../lib/feed.js'
import SentimentChip from './SentimentChip.jsx'
import { Skeleton } from './Skeleton.jsx'

const secondaryButton =
  'inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-4 py-1.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// The summary of one building: sentiment split, most common complaint, busiest category and latest feedback.
// building is the row from the list (it has the coordinates). The numbers come from the summary request.
export default function BuildingSummary({ building, panelId }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ key: null, data: null, error: '' })

  const key = `${building.id}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    api(`/buildings/${building.id}/summary`, { auth: false, silent: true, signal: controller.signal })
      .then((data) => setState({ key, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [building.id, key])

  const settled = state.key === key
  const loading = !settled
  const failed = settled && Boolean(state.error)
  const summary = settled ? state.data : null

  const latitude = building.latitude
  const longitude = building.longitude
  const osmLink = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=19/${latitude}/${longitude}`

  return (
    <div id={panelId} className="mt-4 border-t border-[#efe9db] pt-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={15} aria-hidden="true" className="shrink-0" />
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
        <a
          href={osmLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-deep-teal underline underline-offset-4 hover:text-ink-teal"
        >
          Open in OpenStreetMap
          <ExternalLink size={13} aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>

      {loading && (
        <div role="status" aria-label="Loading summary" className="mt-4 space-y-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-3.5 w-full rounded-full" />
        </div>
      )}

      {failed && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="shrink-0" />
          <span>{state.error}</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)} className={secondaryButton}>
            <RotateCcw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {summary && (
        <div className="mt-4 space-y-5">
          {/* Sentiment split. Icon and word on every row, never color alone. */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Feedback ({summary.building.stats.posts})
            </h3>

            {summary.building.stats.posts === 0 ? (
              <p className="mt-2 text-sm text-text-muted">No feedback for this building yet.</p>
            ) : (
              <ul className="mt-2 space-y-2.5">
                {SENTIMENTS.map((item) => {
                  const Icon = item.icon
                  const count = summary.building.stats[item.value]
                  const percent = Math.round((count / summary.building.stats.posts) * 1000) / 10

                  return (
                    <li key={item.value}>
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="inline-flex items-center gap-1.5 font-medium text-text-main">
                          <Icon size={15} aria-hidden="true" style={{ color: item.color }} />
                          {item.label}
                        </span>
                        <span className="tabular-nums text-text-muted">
                          {count} · {percent}%
                        </span>
                      </div>
                      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#efe9db]">
                        <div
                          role="progressbar"
                          aria-label={item.label}
                          aria-valuenow={percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out"
                          style={{ width: `${percent}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-mist p-3">
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                <TriangleAlert size={13} aria-hidden="true" />
                Most common complaint
              </dt>
              <dd className="mt-1 wrap-break-word text-sm text-text-main">
                {summary.topComplaint ? (
                  <>
                    <span className="font-semibold text-ink-teal">{summary.topComplaint.target}</span>
                    <span className="text-text-muted">
                      {' '}
                      ({summary.topComplaint.reports} negative {summary.topComplaint.reports === 1 ? 'post' : 'posts'})
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">No negative feedback yet</span>
                )}
              </dd>
            </div>

            <div className="rounded-xl bg-mist p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Busiest category</dt>
              <dd className="mt-1 text-sm text-text-main">
                {summary.topCategory ? (
                  <>
                    <span className="font-semibold text-ink-teal">
                      {(CATEGORY_BY_VALUE[summary.topCategory.category] || CATEGORY_BY_VALUE.other).label}
                    </span>
                    <span className="text-text-muted">
                      {' '}
                      ({summary.topCategory.posts} {summary.topCategory.posts === 1 ? 'post' : 'posts'})
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">Nothing yet</span>
                )}
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Latest feedback</h3>

            {summary.recent.length === 0 ? (
              <p className="mt-2 text-sm text-text-muted">Posts that name this building will show up here.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[#efe9db] rounded-xl border border-[#e7e1d3] bg-white">
                {summary.recent.map((post) => (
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
        </div>
      )}
    </div>
  )
}