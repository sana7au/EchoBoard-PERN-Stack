import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CircleAlert,
  EyeOff,
  LoaderCircle,
  Lock,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Users
} from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../components/Toast.jsx'
import { TARGET_ICONS, TYPE_INFO, displayStatus } from '../../lib/polls.js'
import Modal from '../../components/Modal.jsx'
import PollStatusChip from '../../components/PollStatusChip.jsx'
import Countdown from '../../components/Countdown.jsx'
import { FeedSkeleton } from '../../components/Skeleton.jsx'

// Manage polls (Staff Console). Moderators and admins see every poll in one place and can close an open poll
// early or delete one. The access check is done by StaffLayout, and the server checks the role again on every call.

const PAGE_SIZE = 20

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'closed', label: 'Completed' }
]

const EMPTY = {
  key: null,
  polls: [],
  total: 0,
  hasMore: false,
  counts: { all: 0, open: 0, upcoming: 0, closed: 0 },
  clockOffset: 0,
  error: ''
}

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const dangerButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#a84300] px-6 text-sm font-semibold text-white transition hover:bg-[#8a3600] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D55E00] disabled:cursor-wait disabled:opacity-70'

const smallButton =
  'inline-flex items-center gap-1.5 rounded-full border border-[#e7e1d3] bg-white px-3.5 py-1.5 text-sm font-medium text-text-main transition hover:border-deep-teal hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

function buildPath(status, query, offset) {
  const params = new URLSearchParams({ status, limit: String(PAGE_SIZE), offset: String(offset) })

  if (query) params.set('q', query)

  return `/staff/polls?${params.toString()}`
}

// Loads the polls of one tab (and search). A change of tab or search keeps the old cards on screen while the new ones load.
function useStaffPolls(status, query) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(EMPTY)
  const [more, setMore] = useState({ loading: false, error: '' })

  const key = `${status}|${query}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()

    api(buildPath(status, query, 0), { signal: controller.signal })
      .then((data) => {
        setState({
          key,
          polls: data.polls,
          total: data.total,
          hasMore: data.hasMore,
          counts: data.counts,
          clockOffset: Date.parse(data.serverTime) - Date.now(),
          error: ''
        })
        setMore({ loading: false, error: '' })
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ ...EMPTY, key, error: error.message })
      })

    return () => controller.abort()
  }, [key, status, query])

  const settled = state.key === key
  const loadState = settled ? (state.error ? 'error' : 'ready') : state.polls.length > 0 ? 'refreshing' : 'loading'

  const loadMore = useCallback(async () => {
    if (more.loading || !state.hasMore || state.key !== key) return

    setMore({ loading: true, error: '' })

    try {
      const data = await api(buildPath(status, query, state.polls.length))

      setState((current) => {
        if (current.key !== key) return current

        const seen = new Set(current.polls.map((poll) => poll.id))

        return {
          ...current,
          polls: [...current.polls, ...data.polls.filter((poll) => !seen.has(poll.id))],
          total: data.total,
          hasMore: data.hasMore,
          counts: data.counts
        }
      })

      setMore({ loading: false, error: '' })
    } catch (error) {
      setMore({ loading: false, error: error.message })
    }
  }, [key, status, query, state, more.loading])

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  return { ...state, status: loadState, loadingMore: more.loading, moreError: more.error, loadMore, reload }
}

// One confirm window for both actions. mode is 'close' or 'delete'.
function ConfirmPollModal({ mode, poll, isAdmin, onClose, onDone }) {
  const toast = useToast()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const closing = mode === 'close'

  const run = async () => {
    if (submitting) return

    setError('')
    setSubmitting(true)

    try {
      const data = await api(`/staff/polls/${poll.id}${closing ? '/close' : ''}`, {
        method: closing ? 'PATCH' : 'DELETE'
      })

      toast(data.message, 'success')
      onDone()
      onClose()
    } catch (err) {
      setSubmitting(false)

      // The poll changed while the window was open (someone else closed or deleted it)
      if (['POLL_ALREADY_CLOSED', 'POLL_NOT_STARTED', 'NOT_FOUND'].includes(err.code)) {
        toast(err.message, 'error')
        onDone()
        onClose()
        return
      }

      setError(err.message)
    }
  }

  return (
    <Modal
      titleId="manage-poll-title"
      title={closing ? 'Close this poll now?' : 'Delete this poll?'}
      icon={closing ? Lock : Trash2}
      onClose={onClose}
    >
      {closing ? (
        <p className="text-sm text-text-muted">
          Voting stops right away and the final results become public, even if the poll was hiding them. This cannot
          be undone.
        </p>
      ) : (
        <p className="text-sm text-text-muted">
          {poll.voteCount > 0
            ? `This poll already has ${poll.voteCount} ${poll.voteCount === 1 ? 'vote' : 'votes'}. Deleting it removes the question, the options and every vote for good. Closing it instead keeps the results.`
            : 'Nobody has voted yet. Deleting it removes the question and its options for good.'}
          {poll.voteCount > 0 && !isAdmin && ' Only admins can delete a poll that has votes.'}
        </p>
      )}

      <p className="mt-4 wrap-break-word rounded-xl bg-mist p-3 text-sm font-semibold text-ink-teal">{poll.question}</p>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} data-autofocus="" className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={run} disabled={submitting} className={dangerButton}>
          {submitting ? (
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
          ) : closing ? (
            <Lock size={16} aria-hidden="true" />
          ) : (
            <Trash2 size={16} aria-hidden="true" />
          )}
          {submitting ? (closing ? 'Closing...' : 'Deleting...') : closing ? 'Close poll' : 'Delete poll'}
        </button>
      </div>
    </Modal>
  )
}

function PollRow({ poll, now, isAdmin, onClose, onDelete, index }) {
  const status = displayStatus(poll, now)
  const TargetIcon = TARGET_ICONS[poll.target.type] || TARGET_ICONS.campus
  const type = TYPE_INFO[poll.type] || TYPE_INFO.single
  const TypeIcon = type.icon

  const canClose = status === 'open'
  const canDelete = poll.voteCount === 0 || isAdmin

  return (
    <article className="lp-card feed-card feed-card-in p-5" style={{ '--i': index % 12 }}>
      <header className="flex flex-wrap items-center gap-2">
        <PollStatusChip status={status} />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <TypeIcon size={13} aria-hidden="true" />
          {type.label}
        </span>
        {!poll.showLive && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-vanilla px-2.5 py-1 text-xs font-semibold text-ink-teal">
            <EyeOff size={13} aria-hidden="true" />
            Hidden until close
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

      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[#efe9db] pt-3">
        <div className="flex flex-col gap-1">
          <Countdown poll={poll} now={now} />
          <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
            <Users size={14} aria-hidden="true" />
            {poll.voteCount} {poll.voteCount === 1 ? 'voter' : 'voters'}, {poll.optionCount} options
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Link to={`/polls/${poll.id}`} className={smallButton}>
            <ArrowRight size={14} aria-hidden="true" />
            View<span className="sr-only"> poll: {poll.question}</span>
          </Link>

          {canClose && (
            <button type="button" onClick={() => onClose(poll)} className={smallButton}>
              <Lock size={14} aria-hidden="true" />
              Close now<span className="sr-only"> poll: {poll.question}</span>
            </button>
          )}

          {canDelete ? (
            <button type="button" onClick={() => onDelete(poll)} className={smallButton}>
              <Trash2 size={14} aria-hidden="true" />
              Delete<span className="sr-only"> poll: {poll.question}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm text-text-muted" title="Only admins can delete a poll that has votes">
              <Lock size={14} aria-hidden="true" />
              Admin only
            </span>
          )}
        </div>
      </footer>
    </article>
  )
}

export default function ManagePolls() {
  const { user } = useAuth()
  const isAdmin = Boolean(user) && user.role === 'admin'

  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [action, setAction] = useState(null) // { mode, poll }

  // The search runs a moment after the person stops typing
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const { polls, total, hasMore, counts, clockOffset, error, status, loadingMore, moreError, loadMore, reload } =
    useStaffPolls(tab, query)

  // Countdowns tick once a second, on the server's clock
  const [clock, setClock] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const now = clock + clockOffset

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Manage polls</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Every campus poll in one place. Close an open poll early or remove one that is not needed. Staff see
              voter counts only, never who voted or the hidden results.
            </p>
          </div>

          <Link to="/polls/new" className={primaryButton}>
            <Plus size={16} aria-hidden="true" />
            Create a poll
          </Link>
        </header>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Filter polls by status" className="flex flex-wrap gap-2">
            {TABS.map((item) => {
              const active = tab === item.value

              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(item.value)}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                    active
                      ? 'border-deep-teal bg-deep-teal text-white'
                      : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
                  }`}
                >
                  {item.label}
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${active ? 'bg-white/20 text-white' : 'bg-mist text-ink-teal'}`}
                  >
                    {counts[item.value]}
                  </span>
                </button>
              )
            })}
          </div>

          <label className="relative ml-auto block w-full sm:w-72">
            <span className="sr-only">Search polls by question</span>
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              maxLength={100}
              placeholder="Search by question"
              className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white pl-10 pr-4 text-sm text-text-main placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            />
          </label>
        </div>

        <section aria-label="Polls" aria-busy={status === 'loading' || status === 'refreshing'} className="mt-6 min-h-[40vh]">
          {status === 'loading' && <FeedSkeleton count={3} />}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the polls</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button type="button" onClick={reload} className={`${secondaryButton} mt-5`}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && polls.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <SlidersHorizontal size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                {query ? 'No polls match your search' : 'No polls here yet'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {query ? 'Try a different word, or clear the search.' : 'Polls you create show up here.'}
              </p>
            </div>
          )}

          {(status === 'ready' || status === 'refreshing') && polls.length > 0 && (
            <div className={`flex flex-col gap-4 transition-opacity ${status === 'refreshing' ? 'opacity-60' : ''}`}>
              {polls.map((poll, index) => (
                <PollRow
                  key={poll.id}
                  poll={poll}
                  now={now}
                  index={index}
                  isAdmin={isAdmin}
                  onClose={(item) => setAction({ mode: 'close', poll: item })}
                  onDelete={(item) => setAction({ mode: 'delete', poll: item })}
                />
              ))}

              <p className="text-center text-sm text-text-muted">
                Showing {polls.length} of {total} {total === 1 ? 'poll' : 'polls'}
              </p>

              {moreError && (
                <p role="alert" className="text-center text-sm text-[#a84300]">
                  {moreError}
                </p>
              )}

              {hasMore && (
                <div className="flex justify-center">
                  <button type="button" onClick={loadMore} disabled={loadingMore} className={secondaryButton}>
                    {loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                    {loadingMore ? 'Loading...' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {action && (
        <ConfirmPollModal
          mode={action.mode}
          poll={action.poll}
          isAdmin={isAdmin}
          onClose={() => setAction(null)}
          onDone={reload}
        />
      )}
    </main>
  )
}