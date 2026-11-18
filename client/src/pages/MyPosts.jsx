import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CircleAlert,
  CircleCheck,
  Clock,
  FileText,
  Hourglass,
  Lock,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  ThumbsUp,
  Trash2,
  TriangleAlert
} from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import SentimentChip from '../components/SentimentChip.jsx'
import EditPostModal from '../components/EditPostModal.jsx'
import DeleteConfirmModal from '../components/DeleteConfirmModal.jsx'
import { FeedSkeleton } from '../components/Skeleton.jsx'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const smallButton =
  'inline-flex items-center gap-1.5 rounded-full border border-[#e7e1d3] bg-white px-3.5 py-1.5 text-sm font-medium text-text-main transition hover:border-deep-teal hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

// Status is always an icon plus a word, never color alone
const STATUS_STYLES = {
  published: { label: 'Live', icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' },
  held: { label: 'Held for review', icon: Clock, color: '#E69F00', text: '#7a5200', tint: '#fdf3dc' },
  rejected: { label: 'Not published', icon: TriangleAlert, color: '#D55E00', text: '#a84300', tint: '#fbece1' }
}

function StatusChip({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.published
  const Icon = style.icon

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
      style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
    >
      <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
      {style.label}
    </span>
  )
}

function formatCountdown(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

// One timer for the whole page. It ticks once a second and stops by itself after the last edit window ends.
// lastDeadline is the latest deadline among the posts that can still be changed (0 when there is none).
function useNow(lastDeadline) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (lastDeadline <= 0) return undefined

    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current > lastDeadline) clearInterval(timer)
    }, 1000)

    return () => clearInterval(timer)
  }, [lastDeadline])

  return now
}

// Loads the caller's own posts. secondsLeft comes from the database clock, so the countdown starts
// right even when the computer's clock is wrong. deadline is that moment on this computer.
function useMyPosts(enabled) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ key: null, posts: [], error: '' })

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    api('/posts/mine', { signal: controller.signal })
      .then((data) => {
        const received = Date.now()

        setState({
          key: reloadKey,
          posts: data.posts.map((post) => ({
            ...post,
            fetchedAt: received,
            deadline: received + post.secondsLeft * 1000
          })),
          error: ''
        })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key: reloadKey, posts: [], error: error.message })
      })

    return () => controller.abort()
  }, [enabled, reloadKey])

  const status = !enabled ? 'idle' : state.key !== reloadKey ? 'loading' : state.error ? 'error' : 'ready'

  const patchPost = useCallback((id, changes) => {
    setState((current) => ({
      ...current,
      posts: current.posts.map((post) => (post.id === id ? { ...post, ...changes } : post))
    }))
  }, [])

  const removePost = useCallback((id) => {
    setState((current) => ({ ...current, posts: current.posts.filter((post) => post.id !== id) }))
  }, [])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { posts: state.posts, error: state.error, status, patchPost, removePost, reload }
}

function MyPostCard({ post, now, onEdit, onDelete }) {
  const category = CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other
  const CategoryIcon = category.icon

  const canChange = post.status === 'published' || post.status === 'held'
  // The clock never runs behind the moment the data arrived, so the first second is not shown too high
  const clock = Math.max(now, post.fetchedAt)
  const secondsLeft = canChange ? Math.max(0, Math.ceil((post.deadline - clock) / 1000)) : 0

  const place = [post.buildingName, post.floor && `Floor ${post.floor}`, post.room && `Room ${post.room}`]
    .filter(Boolean)
    .join(', ')

  return (
    <article className="lp-card feed-card feed-card-in p-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <CategoryIcon size={14} aria-hidden="true" />
          {category.label}
        </span>
        <h2 className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</h2>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <StatusChip status={post.status} />
          <SentimentChip sentiment={post.sentiment} />
        </span>
      </header>

      <div role="img" aria-label={`Rated ${post.rating} out of 5`} className="mt-3 flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((value) => (
          <Star
            key={value}
            size={16}
            aria-hidden="true"
            className={value <= post.rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
            fill={value <= post.rating ? 'currentColor' : 'none'}
          />
        ))}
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

      {post.status === 'held' && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#fdf3dc] p-3 text-sm text-[#7a5200]">
          <Hourglass size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          A moderator will check this before it appears in the feed.
        </p>
      )}

      {post.status === 'rejected' && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#fbece1] p-3 text-sm text-[#a84300]">
          <TriangleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          A moderator decided this post cannot be shown.
        </p>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#efe9db] pt-3">
        <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)} className="text-sm text-text-muted">
          {timeAgo(post.createdAt)}
        </time>

        <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
          <ThumbsUp size={14} aria-hidden="true" />
          {post.upvotes} {post.upvotes === 1 ? 'me too' : 'me toos'}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canChange && secondsLeft > 0 && (
            <>
              <span
                role="timer"
                className="inline-flex items-center gap-1.5 rounded-full bg-vanilla px-3 py-1 text-sm font-semibold text-ink-teal"
              >
                <Clock size={14} aria-hidden="true" />
                <span className="sr-only">Time left to edit: </span>
                {formatCountdown(secondsLeft)}
                <span className="font-normal"> left to edit</span>
              </span>

              <button type="button" onClick={() => onEdit(post)} className={smallButton}>
                <Pencil size={14} aria-hidden="true" />
                Edit<span className="sr-only"> post about {post.target}</span>
              </button>
              <button type="button" onClick={() => onDelete(post)} className={smallButton}>
                <Trash2 size={14} aria-hidden="true" />
                Delete<span className="sr-only"> post about {post.target}</span>
              </button>
            </>
          )}

          {canChange && secondsLeft === 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
              <Lock size={14} aria-hidden="true" />
              Edit window closed
            </span>
          )}
        </div>
      </footer>
    </article>
  )
}

export default function MyPosts() {
  const navigate = useNavigate()
  const toast = useToast()
  const { user, loading, requireAction } = useAuth()

  const allowed = !loading && gateStatus(user, 'my_posts') === 'ok'
  const { posts, error, status, patchPost, removePost, reload } = useMyPosts(allowed)

  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const lastDeadline = posts.reduce(
    (latest, post) => (post.status === 'published' || post.status === 'held' ? Math.max(latest, post.deadline) : latest),
    0
  )
  const now = useNow(lastDeadline)

  const handleSaved = (changes, message) => {
    patchPost(editing.id, changes)
    toast(message, changes.status === 'held' ? 'info' : 'success')
  }

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">My posts</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Only you can see this page. You can edit or delete a post for 10 minutes after posting.
            </p>
          </div>

          <button type="button" onClick={() => navigate('/feedback/new')} className={primaryButton}>
            <Plus size={16} aria-hidden="true" />
            Post feedback
          </button>
        </header>

        <section aria-label="My posts" className="mt-6 min-h-[50vh]">
          {loading && (
            <div role="status" className="lp-card p-8 text-center text-sm text-text-muted">
              Checking your session...
            </div>
          )}

          {!loading && !allowed && (
            <div className="lp-card flex flex-col items-center p-8 text-center">
              <Lock size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Sign in to see your posts</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                My posts is for students with a verified university email.
              </p>
              <button
                type="button"
                onClick={() => requireAction('my_posts', () => {})}
                className={`${primaryButton} mt-5`}
              >
                <Lock size={15} aria-hidden="true" />
                Sign in or join
              </button>
            </div>
          )}

          {status === 'loading' && <FeedSkeleton count={3} />}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load your posts</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button
                type="button"
                onClick={reload}
                className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && posts.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <FileText size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">You have not posted yet</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                Your feedback appears here, and nobody else can link it to you.
              </p>
            </div>
          )}

          {status === 'ready' && posts.length > 0 && (
            <div className="flex flex-col gap-4">
              {posts.map((post) => (
                <MyPostCard key={post.id} post={post} now={now} onEdit={setEditing} onDelete={setDeleting} />
              ))}
            </div>
          )}
        </section>
      </div>

      {editing && (
        <EditPostModal
          post={editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onExpired={reload}
        />
      )}

      {deleting && (
        <DeleteConfirmModal
          post={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={removePost}
          onExpired={reload}
        />
      )}
    </main>
  )
}