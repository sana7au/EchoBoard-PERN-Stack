import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Clock,
  FileText,
  ListChecks,
  Lock,
  RotateCcw,
  ThumbsUp,
  TriangleAlert,
  Vote
} from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { gateStatus } from '../lib/gates.js'
import { CATEGORY_BY_VALUE, timeAgo } from '../lib/feed.js'
import SentimentChip from '../components/SentimentChip.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import PollStatusChip from '../components/PollStatusChip.jsx'
import { FeedSkeleton } from '../components/Skeleton.jsx'

// My activity: the signed-in person's own posts, me-toos, supported issues and poll votes in one place.
// Only the person themselves can load it. The server finds each list from the person's own hashes.

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const linkClass =
  'rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

// Status is always an icon plus a word, never color alone
const POST_STATUS = {
  published: { label: 'Live', icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' },
  held: { label: 'Held for review', icon: Clock, color: '#E69F00', text: '#7a5200', tint: '#fdf3dc' },
  rejected: { label: 'Not published', icon: TriangleAlert, color: '#D55E00', text: '#a84300', tint: '#fbece1' }
}

function PostStatusChip({ status }) {
  const style = POST_STATUS[status] || POST_STATUS.published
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

function CategoryChip({ category }) {
  const info = CATEGORY_BY_VALUE[category] || CATEGORY_BY_VALUE.other
  const Icon = info.icon

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
      <Icon size={14} aria-hidden="true" />
      {info.label}
    </span>
  )
}

// Loads the activity. The same key pattern as My posts: a reload shows the skeleton again.
function useMyActivity(enabled) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (!enabled) return undefined

    const controller = new AbortController()

    api('/me/activity', { signal: controller.signal })
      .then((data) => setState({ key: reloadKey, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ key: reloadKey, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [enabled, reloadKey])

  const status = !enabled ? 'idle' : state.key !== reloadKey ? 'loading' : state.error ? 'error' : 'ready'
  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { data: state.data, error: state.error, status, reload }
}

function StatTile({ icon: Icon, value, label }) {
  return (
    <div className="lp-card flex items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist text-deep-teal">
        <Icon size={20} aria-hidden="true" />
      </span>
      <div>
        <p className="font-heading text-2xl font-bold leading-none text-ink-teal">{value}</p>
        <p className="mt-1 text-sm text-text-muted">{label}</p>
      </div>
    </div>
  )
}

function Section({ title, hint, total, shown, action, emptyText, children }) {
  return (
    <section aria-label={title} className="lp-card p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-ink-teal">{title}</h2>
          <p className="mt-1 text-sm text-text-muted">{hint}</p>
        </div>
        {action}
      </header>

      {shown === 0 ? (
        <p className="mt-4 rounded-xl bg-mist p-4 text-sm text-text-muted">{emptyText}</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-[#efe9db]">{children}</ul>
          {total > shown && (
            <p className="mt-3 text-sm text-text-muted">
              Showing your latest {shown} of {total}.
            </p>
          )}
        </>
      )}
    </section>
  )
}

export default function MyActivity() {
  const { user, loading, requireAction } = useAuth()

  const allowed = !loading && gateStatus(user, 'my_activity') === 'ok'
  const { data, error, status, reload } = useMyActivity(allowed)

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">My activity</h1>
          <p className="mt-2 max-w-xl text-text-muted">
            Your posts, me-toos, supported issues and votes in one place. Only you can see this page.
          </p>
        </header>

        <div className="mt-6 min-h-[50vh]">
          {loading && (
            <div role="status" className="lp-card p-8 text-center text-sm text-text-muted">
              Checking your session...
            </div>
          )}

          {!loading && !allowed && (
            <div className="lp-card flex flex-col items-center p-8 text-center">
              <Lock size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Sign in to see your activity</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                My activity is for students with a verified university email.
              </p>
              <button
                type="button"
                onClick={() => requireAction('my_activity', () => {})}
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
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load your activity</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button type="button" onClick={reload} className={`${secondaryButton} mt-5`}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && data && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile icon={FileText} value={data.summary.posts} label="Posts" />
                <StatTile icon={ThumbsUp} value={data.summary.meToos} label="Posts backed" />
                <StatTile icon={ListChecks} value={data.summary.issueSupports} label="Issues supported" />
                <StatTile icon={Vote} value={data.summary.pollVotes} label="Poll votes" />
              </div>

              <Section
                title="My recent posts"
                hint="Your latest feedback. Edit or delete is on the My posts page."
                total={data.summary.posts}
                shown={data.recentPosts.length}
                emptyText="You have not posted yet. Your feedback appears here, and nobody else can link it to you."
                action={
                  <Link to="/feedback/mine" className={secondaryButton}>
                    My posts
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              >
                {data.recentPosts.map((post) => (
                  <li key={post.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <CategoryChip category={post.category} />
                    <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</span>
                    <PostStatusChip status={post.status} />
                    <SentimentChip sentiment={post.sentiment} />
                    <span className="ml-auto inline-flex items-center gap-3 text-sm text-text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <ThumbsUp size={14} aria-hidden="true" />
                        {post.upvotes}
                      </span>
                      <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
                    </span>
                  </li>
                ))}
              </Section>

              <Section
                title="Issues I support"
                hint="Grouped complaints where you pressed me too. You get a notification when one changes."
                total={data.summary.issueSupports}
                shown={data.issueSupports.length}
                emptyText="You have not supported an issue yet. Open an issue and press me too to follow it."
                action={
                  <Link to="/issues" className={secondaryButton}>
                    Browse issues
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              >
                {data.issueSupports.map((issue) => (
                  <li key={issue.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <StatusBadge status={issue.status} />
                    <Link to={`/issues/${issue.id}`} className={`min-w-0 wrap-break-word text-sm font-semibold text-ink-teal ${linkClass}`}>
                      {issue.title}
                    </Link>
                    <span className="text-sm text-text-muted">{issue.buildingName || issue.target}</span>
                    <time dateTime={issue.createdAt} className="ml-auto text-sm text-text-muted">
                      {timeAgo(issue.createdAt)}
                    </time>
                  </li>
                ))}
              </Section>

              <Section
                title="Polls I voted in"
                hint="What you chose is shown only to you."
                total={data.summary.pollVotes}
                shown={data.pollVotes.length}
                emptyText="You have not voted in a poll yet."
                action={
                  <Link to="/polls" className={secondaryButton}>
                    Active polls
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              >
                {data.pollVotes.map((poll) => (
                  <li key={poll.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <PollStatusChip status={poll.status} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/polls/${poll.id}`} className={`wrap-break-word text-sm font-semibold text-ink-teal ${linkClass}`}>
                        {poll.question}
                      </Link>
                      <p className="mt-0.5 wrap-break-word text-sm text-text-muted">
                        You chose: {poll.chosen.length > 0 ? poll.chosen.join(', ') : 'an option that was removed'}
                      </p>
                    </div>
                    <time dateTime={poll.votedAt} className="text-sm text-text-muted">
                      {timeAgo(poll.votedAt)}
                    </time>
                  </li>
                ))}
              </Section>

              <Section
                title="Posts I backed"
                hint="Feedback where you pressed me too."
                total={data.summary.meToos}
                shown={data.meToos.length}
                emptyText="You have not backed a post yet. Press me too on feedback you agree with."
                action={
                  <Link to="/feedback" className={secondaryButton}>
                    Browse feedback
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              >
                {data.meToos.map((post) => (
                  <li key={post.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <CategoryChip category={post.category} />
                      <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</span>
                      <SentimentChip sentiment={post.sentiment} />
                      <time dateTime={post.createdAt} className="ml-auto text-sm text-text-muted">
                        {timeAgo(post.createdAt)}
                      </time>
                    </div>
                    <p className="mt-2 wrap-break-word text-sm text-text-muted">
                      {post.snippet}
                      {post.snippet && post.snippet.length >= 160 ? '...' : ''}
                    </p>
                  </li>
                ))}
              </Section>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}