import { CalendarClock, Clock, Lock } from 'lucide-react'
import { formatRemaining, displayStatus } from '../lib/polls.js'
import { formatDateTime, timeAgo } from '../lib/feed.js'

// "Closes in 2h 10m", "Starts in 3:25" (a ticking timer in the last hour) or "Closed 2 d ago".
// now is the server's clock (the page adds the offset), so it is right even if this computer's clock is wrong.
export default function Countdown({ poll, now, large = false }) {
  const status = displayStatus(poll, now)
  const size = large ? 'text-xl font-bold' : 'text-sm font-semibold'

  if (status === 'closed') {
    return (
      <span className={`inline-flex items-center gap-1.5 text-text-muted ${large ? 'text-base font-semibold' : 'text-sm'}`}>
        <Lock size={large ? 18 : 15} aria-hidden="true" />
        <time dateTime={poll.closesAt} title={formatDateTime(poll.closesAt)}>
          Closed {timeAgo(poll.closesAt)}
        </time>
      </span>
    )
  }

  const upcoming = status === 'upcoming'
  const target = upcoming ? poll.opensAt : poll.closesAt
  const Icon = upcoming ? CalendarClock : Clock

  return (
    <span
      role="timer"
      title={formatDateTime(target)}
      className={`inline-flex items-center gap-1.5 text-ink-teal ${size}`}
    >
      <Icon size={large ? 20 : 15} aria-hidden="true" />
      {upcoming ? 'Starts in' : 'Closes in'} {formatRemaining(Date.parse(target) - now)}
    </span>
  )
}