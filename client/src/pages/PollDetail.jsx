import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, CircleAlert, CircleCheck, EyeOff, Lock, Radio, Users, WifiOff } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { formatDateTime } from '../lib/feed.js'
import { TARGET_ICONS, TAB_PATH_BY_STATUS, TYPE_INFO, displayStatus, formatRemaining } from '../lib/polls.js'
import { usePoll } from '../lib/usePoll.js'
import { usePollLive } from '../lib/usePollLive.js'
import { useTicker } from '../lib/useTicker.js'
import PollStatusChip from '../components/PollStatusChip.jsx'
import Countdown from '../components/Countdown.jsx'
import VotePanel from '../components/VotePanel.jsx'
import PollResultBars from '../components/PollResultBars.jsx'
import PollDepartmentSplit from '../components/PollDepartmentSplit.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function BackLink({ to }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
    >
      <ArrowLeft size={15} aria-hidden="true" />
      All polls
    </Link>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Loading poll" className="space-y-4">
      <div className="lp-card p-6">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="mt-4 h-7 w-full" />
        <Skeleton className="mt-2 h-7 w-2/3" />
        <Skeleton className="mt-4 h-5 w-48" />
      </div>
      <div className="lp-card p-6">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="mt-3 h-12 w-full rounded-2xl" />
        <Skeleton className="mt-3 h-12 w-full rounded-2xl" />
      </div>
    </div>
  )
}

// One poll: the question, the countdown, the vote panel and the live results.
export default function PollDetail() {
  const { id } = useParams()
  const pollId = UUID_PATTERN.test(id || '') ? id : ''

  const toast = useToast()
  const { user, loading: authLoading, requireAction } = useAuth()

  // The poll waits for the session check, so it loads once with the right viewer (hasVoted, myOptionIds)
  const { poll, phase, error, clockOffset, patchPoll, reload } = usePoll({
    pollId,
    viewer: user ? user.id : '',
    enabled: !authLoading
  })

  // The live results (Socket.io, with a 5 second refresh while the connection is down)
  const { results, error: liveError, connected, refresh } = usePollLive(pollId)

  const [selected, setSelected] = useState([])
  const [submitting, setSubmitting] = useState(false)

  // The server's clock, ticking every second
  const now = useTicker() + clockOffset

  // The status as it is right now (a poll can open or close while the page is open)
  const status = poll ? (results && results.status === 'closed' ? 'closed' : displayStatus(poll, now)) : ''

  // When the countdown reaches zero the page asks again (a moment later, so the server agrees),
  // so the vote panel changes and a hidden poll shows its numbers without waiting for the next update.
  const pollStatus = poll ? poll.status : ''
  const opensAt = poll ? poll.opensAt : ''
  const closesAt = poll ? poll.closesAt : ''

  useEffect(() => {
    const target = pollStatus === 'upcoming' ? Date.parse(opensAt) : pollStatus === 'open' ? Date.parse(closesAt) : 0
    if (!target) return undefined

    const delay = target - (Date.now() + clockOffset) + 600
    if (delay > 2147483000) return undefined

    const timer = setTimeout(() => {
      reload()
      refresh()
    }, Math.max(0, delay))

    return () => clearTimeout(timer)
  }, [pollStatus, opensAt, closesAt, clockOffset, reload, refresh])

  const toggle = (optionId) => {
    if (poll.type === 'single') {
      setSelected([optionId])
    } else {
      setSelected((current) => (current.includes(optionId) ? current.filter((value) => value !== optionId) : [...current, optionId]))
    }
  }

  const submitVote = async () => {
    if (!poll || selected.length === 0 || submitting) return

    setSubmitting(true)

    try {
      const data = await api(`/polls/${poll.id}/vote`, { method: 'POST', body: { optionIds: selected } })

      patchPoll({ hasVoted: true, myOptionIds: selected })
      toast(data.message, 'success')
    } catch (voteError) {
      if (voteError.code === 'ALREADY_VOTED') {
        toast(voteError.message, 'info')
        reload()
      } else if (voteError.code === 'POLL_CLOSED' || voteError.code === 'POLL_NOT_STARTED') {
        toast(voteError.message, 'error')
        reload()
        refresh()
      } else if (voteError.status !== 401) {
        // A 401 opens the login window by itself
        toast(voteError.message, 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ---------------------------------------------------------------
  // Loading, not found
  // ---------------------------------------------------------------
  if (!pollId || phase === 'error') {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
        <div className="mx-auto max-w-3xl">
          <BackLink to="/polls" />
          <div role="alert" className="lp-card mt-4 flex flex-col items-center p-10 text-center">
            <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
            <h1 className="mt-3 font-heading text-xl font-bold text-ink-teal">This poll could not be found</h1>
            <p className="mt-1 max-w-md text-sm text-text-muted">{pollId ? error : 'The link is not valid.'}</p>
            <Link
              to="/polls"
              className="mt-5 inline-flex h-11 items-center rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist"
            >
              See all polls
            </Link>
          </div>
        </div>
      </main>
    )
  }

  if (!poll) {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
        <div className="mx-auto max-w-3xl">
          <BackLink to="/polls" />
          <div className="mt-4">
            <DetailSkeleton />
          </div>
        </div>
      </main>
    )
  }

  // ---------------------------------------------------------------
  // The poll
  // ---------------------------------------------------------------
  const TargetIcon = TARGET_ICONS[poll.target.type] || TARGET_ICONS.campus
  const type = TYPE_INFO[poll.type] || TYPE_INFO.single
  const TypeIcon = type.icon

  const isStudent = Boolean(user) && user.role === 'student'
  const hideVotePanel = status === 'open' && !isStudent
  const hiddenNow = results && results.visible === false
  const myOptions = poll.options.filter((option) => (poll.myOptionIds || []).includes(option.id))

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <BackLink to={TAB_PATH_BY_STATUS[status] || '/polls'} />

        {/* The question */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-label="Poll">
          <div className="flex flex-wrap items-center gap-2">
            <PollStatusChip status={status} />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
              <TypeIcon size={13} aria-hidden="true" />
              {type.label}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
              <TargetIcon size={13} aria-hidden="true" />
              {poll.target.label}
            </span>

            {status === 'open' && (
              <span
                role="status"
                className={`ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  connected ? 'border-[#009E73] bg-[#e6f5f0] text-[#00694d]' : 'border-[#E69F00] bg-[#fdf3dc] text-[#7a5200]'
                }`}
              >
                {connected ? <Radio size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
                {connected ? 'Live' : 'Reconnecting'}
              </span>
            )}
          </div>

          <h1 className="mt-4 wrap-break-word font-heading text-2xl font-bold leading-snug text-ink-teal sm:text-3xl">
            {poll.question}
          </h1>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-[#efe9db] pt-4">
            <Countdown poll={poll} now={now} large />

            {results && results.visible && (
              <span className="inline-flex items-center gap-1.5 text-sm text-text-muted" aria-live="polite">
                <Users size={16} aria-hidden="true" />
                <span key={results.totalVotes} className="poll-count-in font-semibold text-text-main">
                  {results.totalVotes}
                </span>{' '}
                {results.totalVotes === 1 ? 'voter' : 'voters'}
              </span>
            )}
          </div>
        </section>

        {/* Vote panel, or what replaces it */}
      {!hideVotePanel && (
        <section className="lp-card mt-4 p-5 sm:p-6" aria-label="Your vote">
          {status === 'open' && poll.hasVoted && (
            <div className="flex items-start gap-3 rounded-2xl bg-[#e6f5f0] p-4">
              <CircleCheck size={28} aria-hidden="true" className="feed-pop mt-0.5 shrink-0 text-[#009E73]" />
              <div>
                <h2 className="font-heading text-lg font-bold text-[#00694d]">You voted in this poll</h2>
                {myOptions.length > 0 && (
                  <p className="mt-1 text-sm text-text-main">
                    You chose: <span className="font-semibold">{myOptions.map((option) => option.text).join(', ')}</span>
                  </p>
                )}
                <p className="mt-1 text-xs text-text-muted">Votes are anonymous and cannot be changed.</p>
              </div>
            </div>
          )}

          {status === 'open' && !poll.hasVoted && (
            <>
              <h2 className="mb-3 font-heading text-lg font-bold text-ink-teal">Cast your vote</h2>
              <VotePanel
                poll={poll}
                selected={selected}
                onToggle={toggle}
                onSubmit={() => requireAction('vote_poll', submitVote)}
                submitting={submitting}
              />
            </>
          )}

          {status === 'upcoming' && (
            <>
              <p className="mb-4 flex items-start gap-2 rounded-2xl bg-[#e6f1f8] p-4 text-sm text-[#005a8c]">
                <CalendarClock size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
                <span>
                  Voting opens in <strong>{formatRemaining(Date.parse(poll.opensAt) - now)}</strong> (
                  {formatDateTime(poll.opensAt)}). Here is what you will be asked.
                </span>
              </p>
              <VotePanel poll={poll} selected={[]} onToggle={() => {}} onSubmit={() => {}} submitting={false} interactive={false} />
            </>
          )}

          {status === 'closed' && (
            <div className="flex items-start gap-3 rounded-2xl bg-[#f1efe9] p-4">
              <Lock size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-text-muted" />
              <div>
                <h2 className="font-heading text-lg font-bold text-ink-teal">This poll is closed</h2>
                <p className="mt-1 text-sm text-text-muted">
                  Votes are no longer counted.
                  {poll.hasVoted && myOptions.length > 0 && (
                    <>
                      {' '}You chose: <span className="font-semibold text-text-main">{myOptions.map((option) => option.text).join(', ')}</span>.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

        {/* Results */}
        <section className="lp-card mt-4 p-5 sm:p-6" aria-label="Results">
          <h2 className="font-heading text-lg font-bold text-ink-teal">{status === 'closed' ? 'Final results' : 'Results'}</h2>

          {liveError && !results && <p className="mt-3 text-sm text-[#a84300]">{liveError}</p>}

          {status === 'upcoming' && (
            <p className="mt-3 text-sm text-text-muted">The results will show here once voting opens.</p>
          )}

          {status !== 'upcoming' && !results && !liveError && (
            <div role="status" aria-label="Loading results" className="mt-4 space-y-4">
              {poll.options.map((option) => (
                <div key={option.id}>
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="mt-2 h-3.5 w-full rounded-full" />
                </div>
              ))}
            </div>
          )}

          {status !== 'upcoming' && hiddenNow && (
            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-mist p-4">
              <EyeOff size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
              <div>
                <p className="font-semibold text-ink-teal">The results are hidden until this poll closes</p>
                <p className="mt-1 text-sm text-text-muted">
                  This stops people from simply following the crowd. The numbers appear for everyone on{' '}
                  {formatDateTime(poll.closesAt)}.
                </p>
              </div>
            </div>
          )}

          {status !== 'upcoming' && results && results.visible && (
            <div className="mt-4">
              <PollResultBars options={poll.options} results={results} myOptionIds={poll.myOptionIds || []} />
              <PollDepartmentSplit split={results.split} options={poll.options} />
            </div>
          )}
        </section>
      </div>
    </main>
  )
}