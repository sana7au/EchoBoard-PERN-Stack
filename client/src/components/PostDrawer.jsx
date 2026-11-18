import { useRef } from 'react'
import { CircleAlert, MapPin, Star, UserRound, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import { useFocusTrap } from '../lib/useFocusTrap.js'
import SentimentChip from './SentimentChip.jsx'
import PostActions from './PostActions.jsx'
import { Skeleton } from './Skeleton.jsx'

// Post detail drawer: slides in from the right, traps focus, closes with Escape or a click outside.
export default function PostDrawer({ post, loading, error, onClose, onMeToo, onReport }) {
  const panelRef = useRef(null)

  useFocusTrap(panelRef, true, onClose)

  const category = post ? CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other : null
  const CategoryIcon = category ? category.icon : null

  const place = post
    ? [post.buildingName, post.floor && `Floor ${post.floor}`, post.room && `Room ${post.room}`]
        .filter(Boolean)
        .join(', ')
    : ''

  return (
    <div className="fixed inset-0 z-55">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close details"
        onClick={onClose}
        className="ui-fade absolute inset-0 bg-ink-teal/50"
      />

      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="ui-slide-left absolute right-0 top-0 flex h-full w-[min(100vw,30rem)] flex-col bg-off-white shadow-2xl"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#e7e1d3] px-5">
          <h2 id="drawer-title" className="font-heading text-xl font-bold text-ink-teal">
            Feedback details
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-full p-2 text-ink-teal hover:bg-mist"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && !post && (
            <div role="alert" className="lp-card flex flex-col items-center p-8 text-center">
              <CircleAlert size={28} aria-hidden="true" className="text-[#D55E00]" />
              <p className="mt-3 text-sm text-text-main">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal hover:bg-mist"
              >
                Close
              </button>
            </div>
          )}

          {loading && !post && !error && (
            <div role="status" aria-label="Loading details" className="space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          )}

          {post && (
            <article>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
                  <CategoryIcon size={14} aria-hidden="true" />
                  {category.label}
                </span>
                <SentimentChip sentiment={post.sentiment} />
                {post.mine && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-vanilla px-2.5 py-1 text-xs font-semibold text-ink-teal">
                    <UserRound size={13} aria-hidden="true" />
                    Your post
                  </span>
                )}
              </div>

              <h3 className="mt-4 wrap-break-word font-heading text-2xl font-bold text-ink-teal">{post.target}</h3>

              <div className="mt-3 flex items-center gap-2">
                <span role="img" aria-label={`Rated ${post.rating} out of 5`} className="flex gap-0.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star
                      key={value}
                      size={20}
                      aria-hidden="true"
                      className={value <= post.rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
                      fill={value <= post.rating ? 'currentColor' : 'none'}
                    />
                  ))}
                </span>
                <span className="text-sm font-medium text-text-main">{post.rating} of 5</span>
              </div>

              <p className="mt-5 whitespace-pre-line wrap-break-word text-base leading-relaxed text-text-main">
                {post.content}
              </p>

              {place && (
                <p className="mt-4 flex items-center gap-1.5 text-sm text-text-muted">
                  <MapPin size={15} aria-hidden="true" className="shrink-0" />
                  {place}
                </p>
              )}

              <dl className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-[#e7e1d3] bg-white p-4 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Posted</dt>
                  <dd className="mt-1 text-text-main">
                    <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>
                      {timeAgo(post.createdAt)}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Me too</dt>
                  <dd className="mt-1 text-text-main">
                    {post.upvotes} {post.upvotes === 1 ? 'student' : 'students'}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-xs text-text-muted">Posted anonymously. Nobody can see who wrote it.</p>

              <div className="mt-5">
                <PostActions post={post} onMeToo={onMeToo} onReport={onReport} />
              </div>

              {post.mine && (
                <p className="mt-4 text-sm text-text-muted">
                  You can edit or delete your posts for a short time after posting in{' '}
                  <Link to="/feedback/mine" className="font-semibold text-deep-teal underline underline-offset-4">
                    My posts
                  </Link>
                  .
                </p>
              )}
            </article>
          )}
        </div>
      </aside>
    </div>
  )
}