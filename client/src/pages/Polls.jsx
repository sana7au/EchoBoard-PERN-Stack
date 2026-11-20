import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CalendarX, CircleAlert, Inbox, LoaderCircle, Plus, RotateCcw, Vote } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { gateStatus } from '../lib/gates.js'
import { POLL_TABS } from '../lib/polls.js'
import { usePolls } from '../lib/usePolls.js'
import { useTicker } from '../lib/useTicker.js'
import PollCard, { PollCardSkeleton } from '../components/PollCard.jsx'

const EMPTY_ICONS = { open: Vote, upcoming: CalendarX, closed: Inbox }

// The polls list. Active, Upcoming and Completed are three real pages (/polls, /polls/upcoming, /polls/completed).
export default function Polls() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()

  const tab = POLL_TABS.find((item) => item.path === location.pathname) || POLL_TABS[0]

  // The list waits for the session check, so it loads once with the right viewer (for the "You voted" marks)
  const { polls, total, hasMore, clockOffset, error, status, loadingMore, moreError, loadMore, reload } = usePolls({
    tab: tab.status,
    viewer: user ? user.id : '',
    enabled: !authLoading
  })

  // The server's clock, ticking every second, for the countdowns
  const now = useTicker() + clockOffset

  const canCreate = gateStatus(user, 'create_poll') === 'ok'
  const refreshing = status === 'refreshing'
  const EmptyIcon = EMPTY_ICONS[tab.status]

  const summary =
    status === 'loading'
      ? 'Loading polls...'
      : status === 'error'
        ? ''
        : `Showing ${polls.length} of ${total} ${tab.label.toLowerCase()} ${total === 1 ? 'poll' : 'polls'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Campus polls</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Quick questions for the whole campus. Votes are anonymous, and nobody can see who chose what.
            </p>
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => navigate('/polls/new')}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
            >
              <Plus size={16} aria-hidden="true" />
              Create a poll
            </button>
          )}
        </header>

        {/* Tabs. They are links to real pages, so the address bar and the Polls menu always agree. */}
        <nav aria-label="Poll tabs" className="mt-6 flex gap-2 overflow-x-auto border-b border-[#e7e1d3] pb-0">
          {POLL_TABS.map((item) => {
            const active = item.status === tab.status

            return (
              <Link
                key={item.status}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-deep-teal ${
                  active
                    ? 'border-deep-teal text-deep-teal'
                    : 'border-transparent text-text-muted hover:border-[#d8d2c3] hover:text-ink-teal'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="mt-4 flex h-8 items-center">
          <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
            {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            {refreshing ? 'Updating...' : summary}
          </p>
        </div>

        {/* The list keeps a minimum height, so switching tabs does not make the page jump */}
        <section aria-label={`${tab.label} polls`} className="mt-3 min-h-[50vh]">
          {status === 'loading' && (
            <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading polls">
              {Array.from({ length: 4 }, (_, index) => (
                <PollCardSkeleton key={index} />
              ))}
            </div>
          )}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the polls</h2>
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

          {status === 'ready' && polls.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <EmptyIcon size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">{tab.emptyTitle}</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{tab.emptyText}</p>
            </div>
          )}

          {polls.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`grid gap-4 transition-opacity duration-200 md:grid-cols-2 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {polls.map((poll, index) => (
                <PollCard key={poll.id} poll={poll} now={now} index={index} />
              ))}
            </div>
          )}

          {status === 'ready' && polls.length > 0 && (
            <div className="mt-6 flex flex-col items-center gap-3">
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
                  {loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Load more polls'}
                </button>
              ) : (
                <p className="text-sm text-text-muted">That is every {tab.label.toLowerCase()} poll.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}