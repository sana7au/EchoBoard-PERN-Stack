import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Ban,
  CircleAlert,
  CircleCheck,
  CircleX,
  Flag,
  History,
  Hourglass,
  Inbox,
  Layers,
  LoaderCircle,
  RotateCcw
} from 'lucide-react'
import { api } from '../../lib/api.js'
import { useToast } from '../../components/Toast.jsx'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../../lib/feed.js'
import { useStaffQueue } from '../../lib/useStaffQueue.js'
import ModerationCard from '../../components/ModerationCard.jsx'
import ModerationActionModal from '../../components/ModerationActionModal.jsx'
import { FeedSkeleton } from '../../components/Skeleton.jsx'

const TABS = [
  { value: 'held', label: 'Held', icon: Hourglass, countKey: 'held' },
  { value: 'reported', label: 'Reported', icon: Flag, countKey: 'reported' },
  { value: 'duplicates', label: 'Duplicates', icon: Layers, countKey: null },
  { value: 'history', label: 'Action history', icon: History, countKey: null }
]

const TAB_VALUES = TABS.map((tab) => tab.value)

const EMPTY_TEXT = {
  held: { title: 'No held posts', text: 'Posts with a banned word wait here for a decision.' },
  reported: { title: 'No reported posts', text: 'Posts that students report show up here.' },
  history: { title: 'No actions yet', text: 'Every approve, reject and ban is listed here.' }
}

const LEAVE_MS = 280

const secondaryButton =
  'inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// Action history. Always an icon plus a word, never color alone.
const HISTORY_STYLES = {
  approve_post: { icon: CircleCheck, color: '#009E73', text: '#00694d', tint: '#e6f5f0' },
  reject_post: { icon: CircleX, color: '#D55E00', text: '#a84300', tint: '#fbece1' },
  ban_pseudonym: { icon: Ban, color: '#D55E00', text: '#a84300', tint: '#fbece1' }
}

const FALLBACK_STYLE = { icon: CircleAlert, color: '#8C8573', text: '#5f594b', tint: '#f1efe9' }

function historyLabel(entry) {
  if (entry.action === 'approve_post') return entry.details.outcome === 'kept' ? 'Kept after reports' : 'Approved'
  if (entry.action === 'reject_post') return 'Rejected'
  if (entry.action === 'ban_pseudonym') return 'Banned pseudonym'
  return entry.action
}

function historyNotes(entry) {
  const details = entry.details
  const notes = []

  if (details.reason) notes.push(`Reason: ${details.reason}`)
  if (entry.action === 'ban_pseudonym' && typeof details.rejectedPosts === 'number') {
    notes.push(`${details.rejectedPosts} ${details.rejectedPosts === 1 ? 'post' : 'posts'} rejected`)
  }
  if (details.closedReports > 0) notes.push(`${details.closedReports} ${details.closedReports === 1 ? 'report' : 'reports'} closed`)
  if (details.dismissedReports > 0) notes.push(`${details.dismissedReports} ${details.dismissedReports === 1 ? 'report' : 'reports'} dismissed`)

  return notes
}

function HistoryRow({ entry }) {
  const style = HISTORY_STYLES[entry.action] || FALLBACK_STYLE
  const Icon = style.icon
  const category = CATEGORY_BY_VALUE[entry.details.category]
  const notes = historyNotes(entry)

  return (
    <li className="lp-card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
          style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
        >
          <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
          {historyLabel(entry)}
        </span>

        <span className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">
          {entry.details.target || 'A post'}
          {category && <span className="font-normal text-text-muted"> ({category.label})</span>}
        </span>

        <time dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)} className="ml-auto text-sm text-text-muted">
          {timeAgo(entry.createdAt)}
        </time>
      </div>

      <p className="mt-2 text-sm text-text-muted">By {entry.actorEmail || 'a removed staff account'}</p>

      {notes.length > 0 && <p className="mt-1 wrap-break-word text-sm text-text-main">{notes.join('. ')}.</p>}
    </li>
  )
}

export default function Moderation() {
  const toast = useToast()
  const [searchParams] = useSearchParams()

  const tabParam = searchParams.get('tab')
  const tab = TAB_VALUES.includes(tabParam) ? tabParam : 'held'
  const isPostTab = tab === 'held' || tab === 'reported'

  const { items, total, hasMore, counts, error, status, loadingMore, moreError, loadMore, reload, removeItem, adjustCount } =
    useStaffQueue({ tab, enabled: tab !== 'duplicates' })

  const [leaving, setLeaving] = useState(() => new Set())
  const [busyId, setBusyId] = useState('')
  const [dialog, setDialog] = useState(null) // { kind: 'reject' | 'ban', item }

  const refreshing = status === 'refreshing'
  const tabInfo = TABS.find((item) => item.value === tab)

  // The card slides away, then leaves the list and the badge number goes down.
  // A ban can also reject other held posts, so the list is read again after it.
  const finish = (item, kind, message) => {
    toast(message, 'success')
    setLeaving((current) => new Set(current).add(item.id))

    setTimeout(() => {
      removeItem(item.id)
      adjustCount(tab, -1)
      setLeaving((current) => {
        const next = new Set(current)
        next.delete(item.id)
        return next
      })

      if (kind === 'ban') reload()
    }, LEAVE_MS)
  }

  const approve = async (item) => {
    if (busyId) return

    setBusyId(item.id)

    try {
      const data = await api(`/staff/posts/${item.id}/approve`, { method: 'POST' })
      finish(item, 'approve', data.message)
    } catch (err) {
      if (err.code === 'ALREADY_HANDLED' || err.code === 'NOT_FOUND') {
        toast(err.message, 'info')
        reload()
      } else if (err.status !== 401) {
        // A 401 opens the login window by itself
        toast(err.message, 'error')
      }
    } finally {
      setBusyId('')
    }
  }

  const handleDone = (item, kind, data) => finish(item, kind, data.message)

  const summary =
    status === 'loading'
      ? 'Loading...'
      : status === 'error'
        ? ''
        : tab === 'history'
          ? `Showing ${items.length} of ${total} ${total === 1 ? 'action' : 'actions'}`
          : `Showing ${items.length} of ${total} ${tabInfo.label.toLowerCase()} ${total === 1 ? 'post' : 'posts'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Moderation queue</h1>
          <p className="mt-2 max-w-xl text-text-muted">
            Review held and reported posts. You only see the masked text. Nobody can see who wrote a post, and a ban
            works on the pseudonym only.
          </p>
        </header>

        {/* Tabs. They are links to the same page with ?tab=, so refresh and the back button keep the tab. */}
        <nav aria-label="Moderation tabs" className="mt-6 flex gap-2 overflow-x-auto border-b border-[#e7e1d3]">
          {TABS.map((item) => {
            const active = item.value === tab
            const Icon = item.icon
            const count = item.countKey ? counts[item.countKey] : 0

            return (
              <Link
                key={item.value}
                to={`/staff/moderation?tab=${item.value}`}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-deep-teal ${
                  active
                    ? 'border-deep-teal text-deep-teal'
                    : 'border-transparent text-text-muted hover:border-[#d8d2c3] hover:text-ink-teal'
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                {item.label}
                {item.countKey && count > 0 && (
                  <span className="rounded-full bg-[#D55E00] px-2 py-0.5 text-[11px] font-bold leading-none text-white">
                    {count}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        {tab !== 'duplicates' && (
          <div className="mt-4 flex h-8 items-center">
            <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
              {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
              {refreshing ? 'Updating...' : summary}
            </p>
          </div>
        )}

        {/* The list keeps a minimum height, so switching tabs does not make the page jump */}
        <section aria-label={`${tabInfo.label} list`} className="mt-3 min-h-[50vh]">
          {tab === 'duplicates' && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <Layers size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Duplicate review comes with issues</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                When similar posts are grouped into issues, moderators will merge and split them here (hour H30).
              </p>
            </div>
          )}

          {tab !== 'duplicates' && status === 'loading' && <FeedSkeleton count={3} />}

          {tab !== 'duplicates' && status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load this list</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button type="button" onClick={reload} className={`${secondaryButton} mt-5`}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {tab !== 'duplicates' && status === 'ready' && items.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">{EMPTY_TEXT[tab].title}</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{EMPTY_TEXT[tab].text}</p>
            </div>
          )}

          {isPostTab && items.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`flex flex-col gap-4 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {items.map((item) => (
                <ModerationCard
                  key={item.id}
                  kind={tab}
                  item={item}
                  leaving={leaving.has(item.id)}
                  busy={busyId === item.id}
                  onApprove={approve}
                  onReject={(target) => setDialog({ kind: 'reject', item: target })}
                  onBan={(target) => setDialog({ kind: 'ban', item: target })}
                />
              ))}
            </div>
          )}

          {tab === 'history' && items.length > 0 && (
            <ul
              aria-busy={refreshing}
              className={`flex flex-col gap-3 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {items.map((entry) => (
                <HistoryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}

          {tab !== 'duplicates' && status === 'ready' && items.length > 0 && (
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
                  className={`${secondaryButton} min-w-48 justify-center px-6 py-2.5 disabled:cursor-wait disabled:opacity-70`}
                >
                  {loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                  {loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Load more'}
                </button>
              ) : (
                <p className="text-sm text-text-muted">That is everything in this list.</p>
              )}
            </div>
          )}
        </section>
      </div>

      {dialog && (
        <ModerationActionModal
          kind={dialog.kind}
          item={dialog.item}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onStale={reload}
        />
      )}
    </main>
  )
}