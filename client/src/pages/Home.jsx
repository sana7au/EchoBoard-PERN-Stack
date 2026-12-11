import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Inbox,
  ListChecks,
  LogIn,
  Map as MapIcon,
  MapPin,
  Megaphone,
  MessageSquareText,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  ThumbsUp,
  UserPlus,
  Vote
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { ROLE_LABELS, gateStatus } from '../lib/gates.js'
import { CATEGORY_BY_VALUE, SENTIMENTS, formatDateTime, timeAgo } from '../lib/feed.js'
import { TREND_STYLES, formatDuration } from '../lib/issues.js'
import { formatScore } from '../lib/heatmap.js'
import { useHomeOverview } from '../lib/useHome.js'
import { usePolls } from '../lib/usePolls.js'
import { useTicker } from '../lib/useTicker.js'
import CountUp from '../components/CountUp.jsx'
import GettingStarted from '../components/GettingStarted.jsx'
import PollCard, { PollCardSkeleton } from '../components/PollCard.jsx'
import SentimentChip from '../components/SentimentChip.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const POLL_LIMIT = 2

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const textLink =
  'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

const plural = (count, word) => `${count === 1 ? word : `${word}s`}`

// ---------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------
function SectionHeading({ id, title, intro, linkTo, linkLabel }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="font-heading text-2xl font-bold text-ink-teal">
          {title}
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-text-muted">{intro}</p>
      </div>

      {linkTo && (
        <Link to={linkTo} className={textLink}>
          {linkLabel}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}

function Empty({ icon: Icon = Inbox, title, text }) {
  return (
    <div className="lp-card flex flex-col items-center p-8 text-center">
      <Icon size={30} aria-hidden="true" className="text-deep-teal" />
      <p className="mt-3 font-heading text-lg font-bold text-ink-teal">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-text-muted">{text}</p>
    </div>
  )
}

function ErrorCard({ title, message, onRetry }) {
  return (
    <div role="alert" className="lp-card flex flex-col items-center p-8 text-center">
      <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
      <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-text-muted">{message}</p>
      <button type="button" onClick={onRetry} className={`${secondaryButton} mt-5`}>
        <RotateCcw size={15} aria-hidden="true" />
        Try again
      </button>
    </div>
  )
}

function Stat({ icon: Icon, label, value, children }) {
  return (
    <li className="lp-card p-4">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-mist text-deep-teal">
          <Icon size={16} aria-hidden="true" />
        </span>
        {label}
      </p>
      <p className="mt-3 font-heading text-3xl font-bold text-ink-teal">{value}</p>
      <p className="mt-1 text-xs text-text-muted">{children}</p>
    </li>
  )
}

function StatSkeleton() {
  return (
    <li className="lp-card p-4" aria-hidden="true">
      <Skeleton className="h-8 w-28" />
      <Skeleton className="mt-4 h-9 w-20" />
      <Skeleton className="mt-3 h-4 w-32" />
    </li>
  )
}

function RowSkeleton() {
  return (
    <li className="lp-card p-4" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="ml-auto h-5 w-16" />
      </div>
      <Skeleton className="mt-3 h-5 w-3/4" />
      <Skeleton className="mt-3 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-2/3" />
    </li>
  )
}

// ---------------------------------------------------------------
// Welcome
// ---------------------------------------------------------------
function Welcome({ data }) {
  const navigate = useNavigate()
  const { user, loading, requireAction, openGate } = useAuth()

  const staff = Boolean(user) && (user.role === 'moderator' || user.role === 'admin')
  const locked = gateStatus(user, 'post_feedback') !== 'ok'

  const quickLinks = [
    { to: '/issues', icon: ListChecks, label: 'Issues' },
    { to: '/polls', icon: Vote, label: 'Polls' },
    { to: '/map', icon: MapIcon, label: 'Campus map' },
    { to: '/feedback', icon: MessageSquareText, label: 'Feedback' }
  ]

  const c = data ? data.counters : null

  return (
    <section aria-labelledby="home-welcome" className="rounded-3xl border border-[#e7e1d3] bg-vanilla p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-teal">
        Echo<span className="text-deep-teal">Board</span> Home
      </p>

      {loading ? (
        <div role="status" aria-label="Checking your session" className="mt-3 space-y-3">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
      ) : user ? (
        <>
          <h1 id="home-welcome" className="mt-2 font-heading text-3xl font-bold text-ink-teal sm:text-4xl">
            Welcome back
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-main">
            <span className="min-w-0 wrap-break-word">Signed in as {user.email}</span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-ink-teal">
              {ROLE_LABELS[user.role]}
            </span>
          </p>
        </>
      ) : (
        <>
          <h1 id="home-welcome" className="mt-2 font-heading text-3xl font-bold text-ink-teal sm:text-4xl">
            Welcome to EchoBoard
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-main">
            Anonymous campus feedback that turns into one visible issue and a real answer. Browse everything below, or
            join with your university email to speak up.
          </p>
        </>
      )}

      {/* The one-line answer: what is going on right now */}
      <div className="mt-4 min-h-6 text-sm text-text-main">
        {c ? (
          <p>
            <span className="font-semibold">{c.feedback.thisWeek}</span> new {plural(c.feedback.thisWeek, 'post')} this
            week, <span className="font-semibold">{c.issues.active}</span> open{' '}
            {plural(c.issues.active, 'issue')} and <span className="font-semibold">{c.issues.resolvedLast30}</span>{' '}
            fixed in the last 30 days.
          </p>
        ) : (
          <Skeleton className="h-5 w-80 max-w-full" />
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!loading && !user && (
          <>
            <button type="button" onClick={() => openGate({ mode: 'join' })} className={primaryButton}>
              <UserPlus size={16} aria-hidden="true" />
              Join with a university email
            </button>
            <button type="button" onClick={() => openGate({ mode: 'login' })} className={secondaryButton}>
              <LogIn size={16} aria-hidden="true" />
              Log in
            </button>
          </>
        )}

        {!loading && user && (
          <button
            type="button"
            onClick={() => requireAction('post_feedback', () => navigate('/feedback/new'))}
            className={primaryButton}
          >
            <Plus size={16} aria-hidden="true" />
            Post feedback
            {locked && (
              <>
                <Lock size={14} aria-hidden="true" />
                <span className="sr-only">(locked)</span>
              </>
            )}
          </button>
        )}

        {quickLinks.map(({ to, icon: Icon, label }) => (
          <Link key={to} to={to} className={secondaryButton}>
            <Icon size={16} aria-hidden="true" />
            {label}
          </Link>
        ))}

        {staff && (
          <Link to="/staff/moderation" className={secondaryButton}>
            <ShieldCheck size={16} aria-hidden="true" />
            Staff Console
          </Link>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------
// What is happening
// ---------------------------------------------------------------
function Counters({ data }) {
  if (!data) {
    return (
      <ul role="status" aria-label="Loading the campus numbers" className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <StatSkeleton key={index} />
        ))}
      </ul>
    )
  }

  const c = data.counters
  const trend = TREND_STYLES[c.feedback.trend] || TREND_STYLES.flat
  const TrendIcon = trend.icon

  return (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      <Stat icon={MessageSquareText} label="Feedback" value={<CountUp value={c.feedback.total} />}>
        {c.feedback.thisWeek} this week ·{' '}
        <span className="inline-flex items-center gap-1 font-semibold" style={{ color: trend.text }}>
          <TrendIcon size={12} aria-hidden="true" />
          {trend.label}
        </span>
      </Stat>

      <Stat icon={ListChecks} label="Open issues" value={<CountUp value={c.issues.active} />}>
        {c.issues.total} {plural(c.issues.total, 'issue')} tracked in all
      </Stat>

      <Stat icon={CircleCheck} label="Fixed issues" value={<CountUp value={c.issues.resolved} />}>
        {c.issues.resolvedLast30} in the last 30 days
      </Stat>

      <Stat icon={Megaphone} label="Official responses" value={<CountUp value={c.responses.total} />}>
        {c.responses.last30} in the last 30 days
      </Stat>

      <Stat icon={Vote} label="Open polls" value={<CountUp value={c.polls.open} />}>
        {c.polls.open === 0 ? 'No poll is open right now' : 'Open for voting now'}
      </Stat>
    </ul>
  )
}

function TrendingIssues({ data }) {
  if (!data) {
    return (
      <ul role="status" aria-label="Loading trending issues" className="flex flex-col gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </ul>
    )
  }

  if (data.trendingIssues.length === 0) {
    return (
      <Empty
        icon={CircleCheck}
        title="No open issues"
        text="When similar complaints pile up, they become one issue and show up here."
      />
    )
  }

  return (
    <ul className="flex flex-col gap-3">
      {data.trendingIssues.map((issue, index) => {
        const trend = TREND_STYLES[issue.trend] || TREND_STYLES.flat
        const TrendIcon = trend.icon

        return (
          <li key={issue.id} className="lp-card feed-card feed-card-in p-4" style={{ '--i': index }}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={issue.status} />
              <SentimentChip sentiment={issue.sentiment} />
              <span
                className="ml-auto inline-flex items-center gap-1 text-xs font-semibold"
                style={{ color: trend.text }}
                title={`${issue.thisWeek} this week, ${issue.lastWeek} last week`}
              >
                <TrendIcon size={13} aria-hidden="true" />
                {trend.label}
              </span>
            </div>

            <h4 className="mt-2 wrap-break-word font-heading text-base font-bold leading-snug text-ink-teal">
              <Link
                to={`/issues/${issue.id}`}
                className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
              >
                {issue.title}
              </Link>
            </h4>

            <p className="mt-1 flex items-center gap-1.5 text-xs text-text-muted">
              <MapPin size={13} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 wrap-break-word">{issue.building ? issue.building.name : issue.target}</span>
            </p>

            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
              <span>
                <span className="font-semibold tabular-nums text-text-main">{issue.reports}</span>{' '}
                {plural(issue.reports, 'report')}
              </span>
              <span>
                <span className="font-semibold tabular-nums text-text-main">{issue.thisWeek}</span> new this week
              </span>
              <span className="inline-flex items-center gap-1">
                <ThumbsUp size={12} aria-hidden="true" />
                <span className="font-semibold tabular-nums text-text-main">{issue.supporters}</span> me too
              </span>
            </p>
          </li>
        )
      })}
    </ul>
  )
}

// The open polls. It has its own data (GET /api/polls), so a poll problem never hides the rest of the page,
// and a poll that hides its results still shows no voter count (PollCard follows that rule).
function ActivePolls() {
  const { user, loading } = useAuth()
  const polls = usePolls({ tab: 'open', viewer: user ? user.id : '', enabled: !loading })
  const now = useTicker() + polls.clockOffset

  const shown = polls.polls.slice(0, POLL_LIMIT)

  if (polls.status === 'loading') {
    return (
      <div role="status" aria-label="Loading open polls" className="flex flex-col gap-3">
        <PollCardSkeleton />
        <PollCardSkeleton />
      </div>
    )
  }

  if (polls.status === 'error') {
    return (
      <div role="alert" className="lp-card flex flex-col items-center p-6 text-center">
        <CircleAlert size={26} aria-hidden="true" className="text-[#D55E00]" />
        <p className="mt-2 text-sm text-text-muted">{polls.error}</p>
        <button type="button" onClick={polls.reload} className={`${secondaryButton} mt-4 h-10`}>
          <RotateCcw size={14} aria-hidden="true" />
          Try again
        </button>
      </div>
    )
  }

  if (shown.length === 0) {
    return <Empty icon={Vote} title="No poll is open" text="Staff post new polls here. Check back soon." />
  }

  return (
    <div className="flex flex-col gap-3">
      {shown.map((poll, index) => (
        <PollCard key={poll.id} poll={poll} now={now} index={index} />
      ))}

      {polls.total > POLL_LIMIT && (
        <Link to="/polls" className={`${textLink} self-start`}>
          See all {polls.total} open polls
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}

// ---------------------------------------------------------------
// What are students saying
// ---------------------------------------------------------------
function MoodCard({ data }) {
  const pulse = data ? data.pulse : null
  const total = pulse ? pulse.positive + pulse.neutral + pulse.negative : 0

  return (
    <section aria-labelledby="mood-title" className="lp-card p-5">
      <h3 id="mood-title" className="font-heading text-lg font-bold text-ink-teal">
        Campus mood this week
      </h3>
      <p className="mt-1 text-sm text-text-muted">How the feedback of the last 7 days reads.</p>

      {!pulse && (
        <div role="status" aria-label="Loading the mood" className="mt-4 space-y-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-32" />
        </div>
      )}

      {pulse && total === 0 && <p className="mt-4 text-sm text-text-muted">No feedback in the last 7 days.</p>}

      {pulse && total > 0 && (
        <>
          <div
            role="img"
            aria-label={`${pulse.positive} positive, ${pulse.neutral} neutral and ${pulse.negative} negative posts this week`}
            className="mt-4 flex h-4 overflow-hidden rounded-full border border-[#e7e1d3] bg-off-white"
          >
            {SENTIMENTS.map(
              (item) =>
                pulse[item.value] > 0 && (
                  <span
                    key={item.value}
                    style={{ width: `${(pulse[item.value] / total) * 100}%`, backgroundColor: item.color }}
                  />
                )
            )}
          </div>

          <ul className="mt-3 grid gap-2 text-sm">
            {SENTIMENTS.map((item) => {
              const Icon = item.icon

              return (
                <li key={item.value} className="flex items-center gap-2">
                  <Icon size={15} aria-hidden="true" style={{ color: item.color }} />
                  <span className="text-text-main">{item.label}</span>
                  <span className="ml-auto font-semibold tabular-nums text-text-main">{pulse[item.value]}</span>
                  <span className="w-12 text-right text-xs tabular-nums text-text-muted">
                    {Math.round((pulse[item.value] / total) * 100)}%
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="mt-4 border-t border-[#efe9db] pt-3 text-sm">
            {pulse.small ? (
              <p className="text-text-muted">
                Fewer than {data.minGroupSize} posts this week, so the average is hidden to protect privacy.
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-2 text-text-main">
                Average
                <SentimentChip sentiment={pulse.sentiment} />
                <span className="font-semibold tabular-nums">{formatScore(pulse.avgSentiment)}</span>
              </p>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function LatestFeedback({ data }) {
  if (!data) {
    return (
      <ul role="status" aria-label="Loading the latest feedback" className="flex flex-col gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </ul>
    )
  }

  if (data.latestFeedback.length === 0) {
    return (
      <Empty
        icon={MessageSquareText}
        title="No feedback yet"
        text="Be the first to say something. Nobody can see who wrote it."
      />
    )
  }

  return (
    <ul className="flex flex-col gap-3">
      {data.latestFeedback.map((post, index) => {
        const category = CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other
        const CategoryIcon = category.icon

        return (
          <li key={post.id} className="lp-card feed-card feed-card-in p-4" style={{ '--i': index }}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
                <CategoryIcon size={14} aria-hidden="true" />
                {category.label}
              </span>
              <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{post.target}</span>
              <SentimentChip sentiment={post.sentiment} className="ml-auto" />
            </div>

            <p className="mt-2 whitespace-pre-line wrap-break-word text-sm leading-relaxed text-text-main">
              {post.excerpt}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
              <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>
                {timeAgo(post.createdAt)}
              </time>
              {post.buildingName && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={12} aria-hidden="true" />
                  {post.buildingName}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <ThumbsUp size={12} aria-hidden="true" />
                {post.meToo} me too
              </span>
              <Link
                to={`/feedback?post=${post.id}`}
                className="ml-auto rounded-full px-2 py-1 font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
              >
                Open in the feed
                <span className="sr-only"> ({post.target})</span>
              </Link>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------
// Is the university responding
// ---------------------------------------------------------------
function Accountability({ data }) {
  if (!data) {
    return (
      <ul role="status" aria-label="Loading the response numbers" className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <StatSkeleton key={index} />
        ))}
      </ul>
    )
  }

  const a = data.accountability
  const c = data.counters

  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      <Stat
        icon={ShieldCheck}
        label="Issues acknowledged"
        value={a.acknowledgedShare === null ? '-' : `${a.acknowledgedShare}%`}
      >
        {c.issues.total === 0
          ? 'No issues yet'
          : `${a.acknowledged} of ${c.issues.total} ${plural(c.issues.total, 'issue')} seen by the university`}
      </Stat>

      <Stat
        icon={ListChecks}
        label="Average response time"
        value={a.averageResponseMs === null ? 'None yet' : formatDuration(a.averageResponseMs)}
      >
        From the first report to acknowledged
      </Stat>

      <Stat
        icon={CircleCheck}
        label="Resolution rate"
        value={a.resolutionRate === null ? '-' : `${a.resolutionRate}%`}
      >
        {c.issues.total === 0 ? 'No issues yet' : `${c.issues.resolved} of ${c.issues.total} issues resolved`}
      </Stat>
    </ul>
  )
}

function RecentResponses({ data }) {
  if (!data) {
    return (
      <ul role="status" aria-label="Loading official responses" className="flex flex-col gap-3">
        {Array.from({ length: 2 }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </ul>
    )
  }

  if (data.recentResponses.length === 0) {
    return (
      <Empty
        icon={Megaphone}
        title="No official response yet"
        text="When the university answers an issue, the reply shows up here."
      />
    )
  }

  return (
    <ul className="flex flex-col gap-3">
      {data.recentResponses.map((item, index) => (
        <li key={item.id} className="lp-card feed-card feed-card-in p-4" style={{ '--i': index }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
              <Megaphone size={14} aria-hidden="true" />
              Official response
            </span>
            <StatusBadge status={item.issueStatus} />
            <time
              dateTime={item.createdAt}
              title={formatDateTime(item.createdAt)}
              className="ml-auto text-xs text-text-muted"
            >
              {timeAgo(item.createdAt)}
            </time>
          </div>

          <h4 className="mt-2 wrap-break-word font-heading text-base font-bold leading-snug text-ink-teal">
            <Link
              to={`/issues/${item.issueId}`}
              className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              {item.issueTitle}
            </Link>
          </h4>

          <blockquote className="mt-2 whitespace-pre-line wrap-break-word border-l-4 border-deep-teal pl-3 text-sm leading-relaxed text-text-main">
            {item.excerpt}
          </blockquote>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------
// The page
// ---------------------------------------------------------------
export default function Home() {
  const overview = useHomeOverview()
  const data = overview.data
  const failed = overview.status === 'error'

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <Welcome data={data} />

      <GettingStarted />

      {failed && (
        <div className="mt-8 space-y-8">
          <ErrorCard
            title="Could not load the campus overview"
            message={overview.error}
            onRetry={overview.reload}
          />

          <section aria-labelledby="home-polls-only">
            <SectionHeading
              id="home-polls-only"
              title="Open polls"
              intro="Short campus polls. Results move live while a poll is open."
              linkTo="/polls"
              linkLabel="All polls"
            />
            <div className="mt-4">
              <ActivePolls />
            </div>
          </section>
        </div>
      )}

      {!failed && (
        <>
          {/* 1. What is happening */}
          <section aria-labelledby="home-happening" className="mt-10">
            <SectionHeading
              id="home-happening"
              title="What is happening"
              intro="The campus in numbers, the issues students are talking about most, and the polls you can vote in."
            />

            <div className="mt-4">
              <Counters data={data} />
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading text-lg font-bold text-ink-teal">Trending issues</h3>
                  <Link to="/issues" className={textLink}>
                    All issues
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
                <TrendingIssues data={data} />
              </div>

              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading text-lg font-bold text-ink-teal">Open polls</h3>
                  <Link to="/polls" className={textLink}>
                    All polls
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
                <ActivePolls />
              </div>
            </div>
          </section>

          {/* 2. What are students saying */}
          <section aria-labelledby="home-saying" className="mt-12">
            <SectionHeading
              id="home-saying"
              title="What are students saying"
              intro="The latest anonymous feedback and the mood of the week. Nobody can see who wrote it."
              linkTo="/feedback"
              linkLabel="All feedback"
            />

            <div className="mt-4 grid gap-6 lg:grid-cols-3">
              <MoodCard data={data} />
              <div className="lg:col-span-2">
                <LatestFeedback data={data} />
              </div>
            </div>
          </section>

          {/* 3. Is the university responding */}
          <section aria-labelledby="home-responding" className="mt-12">
            <SectionHeading
              id="home-responding"
              title="Is the university responding"
              intro="How fast issues get acknowledged and fixed, and the newest official replies."
              linkTo="/issues/fixes"
              linkLabel="Wall of fixes"
            />

            <div className="mt-4">
              <Accountability data={data} />
            </div>

            <div className="mt-6">
              <h3 className="mb-3 font-heading text-lg font-bold text-ink-teal">Recent official responses</h3>
              <RecentResponses data={data} />
            </div>
          </section>
        </>
      )}
    </main>
  )
}