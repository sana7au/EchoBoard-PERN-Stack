import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CircleAlert, MapPin, MessageSquareText, Scissors, Star } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import { STATUS_HINTS, TREND_STYLES, formatDay } from '../lib/issues.js'
import { useIssue } from '../lib/useIssue.js'
import { useIssueMeToo } from '../lib/useIssueMeToo.js'
import StatusBadge from '../components/StatusBadge.jsx'
import SentimentChip from '../components/SentimentChip.jsx'
import IssueStepper from '../components/IssueStepper.jsx'
import IssueMeToo from '../components/IssueMeToo.jsx'
import IssueTimeline from '../components/IssueTimeline.jsx'
import IssueAdminPanel from '../components/IssueAdminPanel.jsx'
import SplitIssueModal from '../components/SplitIssueModal.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function BackLink() {
  return (
    <Link
      to="/issues"
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
    >
      <ArrowLeft size={15} aria-hidden="true" />
      All issues
    </Link>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Loading issue" className="space-y-4">
      <div className="lp-card p-5">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="mt-4 h-7 w-full" />
        <Skeleton className="mt-2 h-7 w-2/3" />
        <Skeleton className="mt-4 h-4 w-40" />
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
      <div className="lp-card p-5">
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  )
}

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

// One issue: the header with its numbers, the progress stepper, the accountability timeline, the official responses
// and the posts inside it. Built as one column, so it works at 360 px.
// Admins also get the admin controls. Moderators and admins can select posts and split them into a new issue.
export default function IssueDetail() {
  const { id } = useParams()
  const issueId = UUID_PATTERN.test(id || '') ? id : ''

  const navigate = useNavigate()
  const toast = useToast()
  const { user, loading: authLoading } = useAuth()

  // The issue waits for the session check, so it loads once with the right viewer ("did I say me too?")
  const { data, phase, error, patchIssue, reload } = useIssue({
    issueId,
    viewer: user ? user.id : '',
    enabled: !authLoading
  })

  const meToo = useIssueMeToo(patchIssue)

  // The posts a moderator ticked for a split, and whether the confirmation window is open
  const [selected, setSelected] = useState([])
  const [splitting, setSplitting] = useState(false)

  const toggle = (postId) => {
    setSelected((current) => (current.includes(postId) ? current.filter((value) => value !== postId) : [...current, postId]))
  }

  // ---------------------------------------------------------------
  // Not found, loading
  // ---------------------------------------------------------------
  if (!issueId || phase === 'error') {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
        <div className="mx-auto max-w-3xl">
          <BackLink />
          <div role="alert" className="lp-card mt-4 flex flex-col items-center p-10 text-center">
            <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
            <h1 className="mt-3 font-heading text-xl font-bold text-ink-teal">This issue could not be found</h1>
            <p className="mt-1 max-w-md text-sm text-text-muted">{issueId ? error : 'The link is not valid.'}</p>
            <Link
              to="/issues"
              className="mt-5 inline-flex h-11 items-center rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist"
            >
              See all issues
            </Link>
          </div>
        </div>
      </main>
    )
  }

  if (!data) {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
        <div className="mx-auto max-w-3xl">
          <BackLink />
          <div className="mt-4">
            <DetailSkeleton />
          </div>
        </div>
      </main>
    )
  }

  // ---------------------------------------------------------------
  // The issue
  // ---------------------------------------------------------------
  const { issue, posts, postsShown, postsTotal, responses } = data

  const category = CATEGORY_BY_VALUE[issue.category] || CATEGORY_BY_VALUE.other
  const CategoryIcon = category.icon

  const trend = TREND_STYLES[issue.stats.trend] || TREND_STYLES.flat
  const TrendIcon = trend.icon

  const isAdmin = gateStatus(user, 'manage_issue') === 'ok'
  const isStaff = gateStatus(user, 'review_duplicates') === 'ok'

  // Only ticked posts that are still on screen count. At least one post must stay in the original issue.
  const chosen = selected.filter((postId) => posts.some((post) => post.id === postId))
  const closed = issue.status === 'resolved'
  const canSplit = !closed && chosen.length > 0 && chosen.length < postsTotal

  const handleSplit = (result) => {
    toast(result.message, 'success')
    setSelected([])
    navigate(`/issues/${result.issueId}`)
  }

  const place = [issue.building ? issue.building.name : null, issue.department ? issue.department.name : null]
    .filter(Boolean)
    .join(' · ')

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <BackLink />

        {/* Header */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-label="Issue">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={issue.status} />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
              <CategoryIcon size={14} aria-hidden="true" />
              {category.label}
            </span>
            <SentimentChip sentiment={issue.stats.sentiment} className="ml-auto" />
          </div>

          <h1 className="mt-4 wrap-break-word font-heading text-2xl font-bold leading-snug text-ink-teal sm:text-3xl">
            {issue.title}
          </h1>

          <p className="mt-2 flex items-start gap-1.5 text-sm text-text-muted">
            <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="min-w-0 wrap-break-word">{place || issue.target}</span>
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-[#e7e1d3] bg-white p-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Reports</dt>
              <dd className="mt-1 text-lg font-bold tabular-nums text-ink-teal">{issue.stats.reports}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Me too</dt>
              <dd className="mt-1 text-lg font-bold tabular-nums text-ink-teal">{issue.supporters}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">First reported</dt>
              <dd className="mt-1 text-text-main">
                <time dateTime={issue.stats.firstReportedAt} title={formatDateTime(issue.stats.firstReportedAt)}>
                  {formatDay(issue.stats.firstReportedAt)}
                </time>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Trend</dt>
              <dd className="mt-1">
                <span className="inline-flex items-center gap-1 font-semibold" style={{ color: trend.text }}>
                  <TrendIcon size={15} aria-hidden="true" />
                  {trend.label}
                </span>
                <span className="mt-0.5 block text-xs text-text-muted">
                  {issue.stats.thisWeek} this week, {issue.stats.lastWeek} last week
                </span>
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <IssueMeToo issue={issue} onMeToo={meToo} />
            <p className="text-xs text-text-muted">
              Average rating feeling: <span className="font-semibold text-text-main">{issue.stats.sentiment}</span>
            </p>
          </div>
        </section>

        {/* Progress */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-label="Progress">
          <h2 className="font-heading text-lg font-bold text-ink-teal">Progress</h2>
          <div className="mt-4">
            <IssueStepper status={issue.status} />
          </div>
          <p className="mt-4 text-sm text-text-muted">{STATUS_HINTS[issue.status]}</p>
        </section>

        {/* The accountability timeline, with the response time and the resolution time */}
        <IssueTimeline data={data} />

        {/* Admin controls (admins only) */}
        {isAdmin && <IssueAdminPanel issue={issue} onChanged={reload} />}

        {/* Official responses */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-labelledby="responses-title">
          <h2 id="responses-title" className="font-heading text-lg font-bold text-ink-teal">
            Official responses
          </h2>

          {responses.length === 0 ? (
            <p className="mt-3 text-sm text-text-muted">The university has not replied to this issue yet.</p>
          ) : (
            <ol className="mt-4 space-y-3">
              {responses.map((response) => (
                <li key={response.id} className="rounded-2xl bg-vanilla p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink-teal">
                    <MessageSquareText size={16} aria-hidden="true" />
                    Official response
                    <time
                      dateTime={response.createdAt}
                      title={formatDateTime(response.createdAt)}
                      className="ml-auto text-xs font-normal text-text-muted"
                    >
                      {timeAgo(response.createdAt)}
                    </time>
                  </p>
                  <p className="mt-2 whitespace-pre-line wrap-break-word text-[15px] leading-relaxed text-text-main">
                    {response.body}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* The posts inside the issue */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-labelledby="posts-title">
          <h2 id="posts-title" className="font-heading text-lg font-bold text-ink-teal">
            Supporting posts <span className="text-sm font-normal text-text-muted">({postsTotal})</span>
          </h2>
          <p className="mt-1 text-xs text-text-muted">Anonymous feedback from students. Nobody can see who wrote it.</p>

          {/* Moderator tools: pick the posts that belong to a different problem */}
          {isStaff && (
            <div className="mt-4 rounded-xl bg-vanilla p-3 text-sm text-text-main">
              <p className="font-semibold text-ink-teal">Moderator tools</p>
              <p className="mt-1 text-xs">
                {closed
                  ? 'A resolved issue is closed, so it cannot be split.'
                  : 'Tick the posts that belong to a different problem, then split them into a new issue. At least one post must stay here.'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSplitting(true)}
                  disabled={!canSplit}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-deep-teal px-4 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Scissors size={15} aria-hidden="true" />
                  Split {chosen.length > 0 ? `${chosen.length} out` : 'selected posts'}
                </button>

                <Link
                  to="/staff/moderation?tab=duplicates"
                  className="inline-flex h-10 items-center rounded-full border-2 border-deep-teal bg-white px-4 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
                >
                  Find duplicates
                </Link>
              </div>

              {chosen.length > 0 && chosen.length >= postsTotal && (
                <p role="status" className="mt-2 text-xs text-[#a84300]">
                  Leave at least one post in this issue.
                </p>
              )}
            </div>
          )}

          <ul className="mt-4 space-y-3">
            {posts.map((post) => (
              <li key={post.id} className="rounded-2xl border border-[#e7e1d3] bg-white p-4">
                {isStaff && !closed && (
                  <label className="mb-2 flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-teal">
                    <input
                      type="checkbox"
                      checked={chosen.includes(post.id)}
                      onChange={() => toggle(post.id)}
                      className="h-4 w-4 shrink-0 accent-deep-teal"
                    />
                    Select to split out
                    <span className="sr-only"> this post about {post.target}</span>
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Stars rating={post.rating} />
                  <SentimentChip sentiment={post.sentiment} />
                  <time
                    dateTime={post.createdAt}
                    title={formatDateTime(post.createdAt)}
                    className="ml-auto text-xs text-text-muted"
                  >
                    {timeAgo(post.createdAt)}
                  </time>
                </div>

                <p className="mt-2 whitespace-pre-line wrap-break-word text-sm leading-relaxed text-text-main">{post.content}</p>

                <Link
                  to={`/feedback?post=${post.id}`}
                  className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                >
                  Open in the feed
                  <span className="sr-only"> ({post.target})</span>
                </Link>
              </li>
            ))}
          </ul>

          {postsShown < postsTotal && (
            <p className="mt-3 text-xs text-text-muted">
              Showing the newest {postsShown} of {postsTotal} posts.
            </p>
          )}
        </section>
      </div>

      {splitting && (
        <SplitIssueModal
          issue={issue}
          postIds={chosen}
          onClose={() => setSplitting(false)}
          onDone={handleSplit}
          onStale={reload}
        />
      )}
    </main>
  )
}