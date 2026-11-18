import { MapPin, PanelRightOpen, Star, UserRound } from 'lucide-react'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import SentimentChip from './SentimentChip.jsx'
import PostActions from './PostActions.jsx'

function Stars({ rating }) {
  return (
    <div role="img" aria-label={`Rated ${rating} out of 5`} className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          size={16}
          aria-hidden="true"
          className={value <= rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
          fill={value <= rating ? 'currentColor' : 'none'}
        />
      ))}
    </div>
  )
}

// onMeToo, onReport and onOpen are passed in by the page.
export default function PostCard({ post, index = 0, onMeToo, onReport, onOpen }) {
  const category = CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other
  const CategoryIcon = category.icon

  const place = [post.buildingName, post.floor && `Floor ${post.floor}`, post.room && `Room ${post.room}`]
    .filter(Boolean)
    .join(', ')

  return (
    <article className="lp-card feed-card feed-card-in p-5" style={{ '--i': index % 20 }}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <CategoryIcon size={14} aria-hidden="true" />
          {category.label}
        </span>
        <h2 className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</h2>
        {post.mine && (
          <span className="inline-flex items-center gap-1 rounded-full bg-vanilla px-2.5 py-1 text-xs font-semibold text-ink-teal">
            <UserRound size={13} aria-hidden="true" />
            Your post
          </span>
        )}
        <SentimentChip sentiment={post.sentiment} className="ml-auto" />
      </header>

      <div className="mt-3">
        <Stars rating={post.rating} />
      </div>

      <p className="mt-3 whitespace-pre-line wrap-break-word text-[15px] leading-relaxed text-text-main">
        {post.content}
      </p>

      {place && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-text-muted">
          <MapPin size={15} aria-hidden="true" className="shrink-0" />
          {place}
        </p>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#efe9db] pt-3">
        <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)} className="text-sm text-text-muted">
          {timeAgo(post.createdAt)}
        </time>

        {onOpen && (
          <button
            type="button"
            onClick={() => onOpen(post)}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
          >
            <PanelRightOpen size={15} aria-hidden="true" />
            Details
            <span className="sr-only"> for {post.target}</span>
          </button>
        )}

        <div className="ml-auto">
          <PostActions post={post} onMeToo={onMeToo} onReport={onReport} />
        </div>
      </footer>
    </article>
  )
}