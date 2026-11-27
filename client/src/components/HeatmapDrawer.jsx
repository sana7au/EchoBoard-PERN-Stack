import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, LoaderCircle, MapPin, RotateCcw, Star, X } from 'lucide-react'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import { formatScore, formatWeekRange } from '../lib/heatmap.js'
import { useFocusTrap } from '../lib/useFocusTrap.js'
import { useHeatmapPosts } from '../lib/useHeatmap.js'
import SentimentChip from './SentimentChip.jsx'
import { Skeleton } from './Skeleton.jsx'

function Stars({ rating }) {
  return (
    <span role="img" aria-label={`Rated ${rating} out of 5`} className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          size={14}
          aria-hidden="true"
          className={value <= rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
          fill={value <= rating ? 'currentColor' : 'none'}
        />
      ))}
    </span>
  )
}

// The posts behind one heatmap cell. cell: { departmentId, departmentName, weekStart }.
// filters: the category and sentiment filters of the page, so the drawer matches the grid.
// The posts are masked text with no author, like everywhere else in the app.
export default function HeatmapDrawer({ cell, filters, onClose }) {
  const panelRef = useRef(null)

  useFocusTrap(panelRef, true, onClose)

  const { status, data, posts, hasMore, error, loadingMore, moreError, loadMore, reload } = useHeatmapPosts({
    cellDepartment: cell.departmentId || 'none',
    weekStart: cell.weekStart,
    category: filters.category,
    sentiment: filters.sentiment
  })

  return (
    <div className="fixed inset-0 z-55">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close posts"
        onClick={onClose}
        className="ui-fade absolute inset-0 bg-ink-teal/50"
      />

      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="heatmap-drawer-title"
        className="ui-slide-left absolute right-0 top-0 flex h-full w-[min(100vw,32rem)] flex-col bg-off-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#e7e1d3] px-5 py-4">
          <div className="min-w-0">
            <h2 id="heatmap-drawer-title" className="wrap-break-word font-heading text-xl font-bold text-ink-teal">
              {cell.departmentName}
            </h2>
            <p className="text-sm text-text-muted">{formatWeekRange(cell.weekStart)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close posts"
            className="rounded-full p-2 text-ink-teal hover:bg-mist"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {status === 'loading' && (
            <div role="status" aria-label="Loading posts" className="space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-8 text-center">
              <CircleAlert size={28} aria-hidden="true" className="text-[#D55E00]" />
              <p className="mt-3 text-sm text-text-main">{error}</p>
              <button
                type="button"
                onClick={reload}
                className="mt-4 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal hover:bg-mist"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#e7e1d3] bg-white p-4 text-sm">
                <span className="text-text-main">
                  <span className="font-heading text-2xl font-bold tabular-nums text-ink-teal">{data.total}</span>{' '}
                  {data.total === 1 ? 'post' : 'posts'}
                </span>
                <span className="text-text-muted">
                  Average <span className="font-semibold tabular-nums text-text-main">{formatScore(data.avgSentiment)}</span>
                </span>
                <SentimentChip sentiment={data.sentiment} className="ml-auto" />
              </div>

              <p className="mt-3 text-xs text-text-muted">
                Anonymous feedback. Nobody can see who wrote it. Newest first.
              </p>

              <ul className="mt-4 space-y-3">
                {posts.map((post) => {
                  const category = CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other
                  const CategoryIcon = category.icon

                  const place = [post.buildingName, post.floor && `Floor ${post.floor}`, post.room && `Room ${post.room}`]
                    .filter(Boolean)
                    .join(', ')

                  return (
                    <li key={post.id} className="rounded-2xl border border-[#e7e1d3] bg-white p-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
                          <CategoryIcon size={14} aria-hidden="true" />
                          {category.label}
                        </span>
                        <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</span>
                        <SentimentChip sentiment={post.sentiment} className="ml-auto" />
                      </div>

                      <div className="mt-2">
                        <Stars rating={post.rating} />
                      </div>

                      <p className="mt-2 whitespace-pre-line wrap-break-word text-sm leading-relaxed text-text-main">
                        {post.content}
                      </p>

                      {place && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-text-muted">
                          <MapPin size={13} aria-hidden="true" className="shrink-0" />
                          {place}
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-3">
                        <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)} className="text-xs text-text-muted">
                          {timeAgo(post.createdAt)}
                        </time>
                        <Link
                          to={`/feedback?post=${post.id}`}
                          className="ml-auto inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                        >
                          Open in the feed
                          <span className="sr-only"> ({post.target})</span>
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ul>

              <div className="mt-5 flex flex-col items-center gap-3">
                {moreError && (
                  <p role="alert" className="text-sm text-[#a84300]">
                    {moreError}
                  </p>
                )}

                {hasMore ? (
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="inline-flex min-w-48 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-6 py-2.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70"
                  >
                    {loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                    {loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Load more posts'}
                  </button>
                ) : (
                  <p className="text-sm text-text-muted">That is every post in this cell.</p>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}