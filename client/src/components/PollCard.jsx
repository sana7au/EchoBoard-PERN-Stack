import { Link } from 'react-router-dom'
import { ArrowRight, CircleCheck, EyeOff, Users } from 'lucide-react'
import { TARGET_ICONS, TYPE_INFO, displayStatus } from '../lib/polls.js'
import PollStatusChip from './PollStatusChip.jsx'
import Countdown from './Countdown.jsx'
import { Skeleton } from './Skeleton.jsx'

// One poll in the list. The card summarizes. The vote panel and the live results are on the poll's own page
// (a connection can follow only a few polls at once, so the list stays quiet).
// now is the server's clock.
export default function PollCard({ poll, now, index = 0 }) {
  const status = displayStatus(poll, now)
  const TargetIcon = TARGET_ICONS[poll.target.type] || TARGET_ICONS.campus
  const type = TYPE_INFO[poll.type] || TYPE_INFO.single
  const TypeIcon = type.icon

  // A poll that hides its results gives no voter count either (voteCount is null) until it closes
  const hidden = poll.voteCount === null && status !== 'closed'

  let actionLabel = 'View details'
  if (status === 'open') actionLabel = poll.hasVoted ? 'View results' : 'Vote now'
  if (status === 'closed') actionLabel = 'See results'

  return (
    <article className="lp-card feed-card feed-card-in flex flex-col p-5" style={{ '--i': index % 12 }}>
      <header className="flex flex-wrap items-center gap-2">
        <PollStatusChip status={status} />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <TypeIcon size={13} aria-hidden="true" />
          {type.label}
        </span>
        {poll.hasVoted && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5f0] px-2.5 py-1 text-xs font-semibold text-[#00694d]">
            <CircleCheck size={13} aria-hidden="true" />
            You voted
          </span>
        )}
      </header>

      <h2 className="mt-3 wrap-break-word font-heading text-lg font-bold leading-snug text-ink-teal">
        <Link
          to={`/polls/${poll.id}`}
          className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
        >
          {poll.question}
        </Link>
      </h2>

      <p className="mt-2 flex items-center gap-1.5 text-sm text-text-muted">
        <TargetIcon size={15} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 wrap-break-word">{poll.target.label}</span>
      </p>

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#efe9db] pt-3">
          <div className="flex flex-col gap-1">
            <Countdown poll={poll} now={now} />
            <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
              {hidden ? (
                <>
                  <EyeOff size={14} aria-hidden="true" />
                  Results hidden until it closes
                </>
              ) : status === 'upcoming' ? (
                <>
                  {poll.optionCount} options
                </>
              ) : (
                <>
                  <Users size={14} aria-hidden="true" />
                  {poll.voteCount} {poll.voteCount === 1 ? 'voter' : 'voters'}
                </>
              )}
            </span>
          </div>

          <Link
            to={`/polls/${poll.id}`}
            className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal ${
              status === 'open' && !poll.hasVoted
                ? 'bg-deep-teal text-white hover:bg-ink-teal'
                : 'border-2 border-deep-teal bg-white text-deep-teal hover:bg-mist'
            }`}
          >
            {actionLabel}
            <span className="sr-only"> for {poll.question}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}

export function PollCardSkeleton() {
  return (
    <div className="lp-card flex flex-col p-5" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-28 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-5 w-full" />
      <Skeleton className="mt-2 h-5 w-3/4" />
      <Skeleton className="mt-3 h-4 w-32" />
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#efe9db] pt-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-10 w-28 rounded-full" />
      </div>
    </div>
  )
}