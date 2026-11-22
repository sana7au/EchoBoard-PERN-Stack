import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  CircleAlert,
  CircleCheck,
  Inbox,
  ListChecks,
  LoaderCircle,
  Lock,
  MessageSquareText,
  RotateCcw
} from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useNotifications } from '../context/NotificationsContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'
import { formatDateTime, timeAgo } from '../lib/feed.js'
import { useNotificationList } from '../lib/useNotificationList.js'
import { Skeleton } from '../components/Skeleton.jsx'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const FILTERS = [
  { value: false, label: 'All' },
  { value: true, label: 'Unread' }
]

function NotificationSkeleton() {
  return (
    <div className="lp-card flex items-start gap-3 p-4" aria-hidden="true">
      <Skeleton className="h-10 w-10 rounded-xl" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-3.5 w-20" />
      </div>
    </div>
  )
}

// One notification. It is a link to the issue. Unread ones carry the word "New", never color alone.
function NotificationItem({ item, index, onOpen }) {
  const Icon = item.kind === 'response' ? MessageSquareText : ListChecks

  return (
    <li>
      <Link
        to={item.link || '/issues'}
        onClick={() => onOpen(item)}
        className="lp-card feed-card feed-card-in flex items-start gap-3 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
        style={{
          '--i': index % 12,
          borderColor: item.isRead ? undefined : '#0f766e',
          backgroundColor: item.isRead ? undefined : '#e6f6f4'
        }}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-deep-teal">
          <Icon size={20} aria-hidden="true" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink-teal">{item.title}</span>
            {!item.isRead && (
              <span className="rounded-full bg-deep-teal px-2 py-0.5 text-[11px] font-bold text-white">New</span>
            )}
          </span>
          <span className="mt-1 block wrap-break-word text-sm text-text-main">{item.message}</span>
          <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)} className="mt-1 block text-xs text-text-muted">
            {timeAgo(item.createdAt)}
          </time>
        </span>
      </Link>
    </li>
  )
}

// The notifications page (/notifications): updates on the issues you follow
export default function Notifications() {
  const toast = useToast()
  const { user, loading, requireAction } = useAuth()
  const { unreadCount, setUnreadCount, refresh } = useNotifications()

  const [unreadOnly, setUnreadOnly] = useState(false)
  const [busy, setBusy] = useState(false)

  const allowed = !loading && gateStatus(user, 'notifications') === 'ok'

  const list = useNotificationList({ unreadOnly, enabled: allowed, onUnreadCount: setUnreadCount })

  const refreshing = list.status === 'refreshing'

  // Opening a notification marks it as read. The card and the bell change at once. If the server refuses,
  // the change is undone and the bell asks the server for the real number.
  const handleOpen = (item) => {
    if (item.isRead) return

    list.patchItem(item.id, { isRead: true })
    setUnreadCount(Math.max(0, unreadCount - 1))

    api(`/notifications/${item.id}/read`, { method: 'PATCH', silent: true }).catch(() => {
      list.patchItem(item.id, { isRead: false })
      refresh()
    })
  }

  const markAll = async () => {
    if (busy) return

    setBusy(true)

    try {
      await api('/notifications/read-all', { method: 'POST' })

      list.markAllRead()
      setUnreadCount(0)

      // In the Unread tab nothing is left to show
      if (unreadOnly) list.reload()
    } catch (error) {
      // A 401 opens the login window by itself
      if (error.status !== 401) toast(error.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const summary =
    list.status === 'loading'
      ? 'Loading notifications...'
      : list.status === 'error'
        ? ''
        : `Showing ${list.items.length} of ${list.total} ${unreadOnly ? 'unread ' : ''}${list.total === 1 ? 'notification' : 'notifications'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Notifications</h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Updates on the issues you follow: the ones you said me too on, and the ones that include your posts.
              Nobody can see which issues you follow.
            </p>
          </div>

          {allowed && (
            <button type="button" onClick={markAll} disabled={busy || unreadCount === 0} className={secondaryButton}>
              {busy ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <CircleCheck size={16} aria-hidden="true" />}
              Mark all as read
            </button>
          )}
        </header>

        {loading && (
          <div role="status" className="lp-card mt-6 p-8 text-center text-sm text-text-muted">
            Checking your session...
          </div>
        )}

        {!loading && !allowed && (
          <div className="lp-card mt-6 flex flex-col items-center p-8 text-center">
            <Lock size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Sign in to see your notifications</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              Notifications are for students with a verified university email.
            </p>
            <button type="button" onClick={() => requireAction('notifications', () => {})} className={`${primaryButton} mt-5`}>
              <Lock size={15} aria-hidden="true" />
              Sign in or join
            </button>
          </div>
        )}

        {allowed && (
          <>
            {/* All or Unread */}
            <div role="group" aria-label="Show notifications" className="mt-6 flex gap-2">
              {FILTERS.map((filter) => {
                const active = unreadOnly === filter.value

                return (
                  <button
                    key={filter.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setUnreadOnly(filter.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                      active
                        ? 'border-deep-teal bg-deep-teal text-white'
                        : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
                    }`}
                  >
                    {filter.label}
                    {filter.value && unreadCount > 0 && (
                      <span className={`rounded-full px-1.5 text-[11px] font-bold ${active ? 'bg-white text-deep-teal' : 'bg-[#D55E00] text-white'}`}>
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="mt-4 flex h-8 items-center">
              <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
                {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
                {refreshing ? 'Updating...' : summary}
              </p>
            </div>

            <section aria-label="Notifications" className="mt-3 min-h-[40vh]">
              {list.status === 'loading' && (
                <div className="flex flex-col gap-3" role="status" aria-label="Loading notifications">
                  {Array.from({ length: 3 }, (_, index) => (
                    <NotificationSkeleton key={index} />
                  ))}
                </div>
              )}

              {list.status === 'error' && (
                <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
                  <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
                  <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load your notifications</h2>
                  <p className="mt-1 max-w-md text-sm text-text-muted">{list.error}</p>
                  <button type="button" onClick={list.reload} className={`${secondaryButton} mt-5`}>
                    <RotateCcw size={15} aria-hidden="true" />
                    Try again
                  </button>
                </div>
              )}

              {list.status === 'ready' && list.items.length === 0 && (
                <div className="lp-card flex flex-col items-center p-10 text-center">
                  {unreadOnly ? (
                    <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
                  ) : (
                    <Bell size={32} aria-hidden="true" className="text-deep-teal" />
                  )}
                  <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                    {unreadOnly ? 'Nothing unread' : 'No notifications yet'}
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-text-muted">
                    {unreadOnly
                      ? 'You have read everything.'
                      : 'When the university changes the status of an issue you follow, or replies to it, it shows up here.'}
                  </p>
                </div>
              )}

              {list.items.length > 0 && (
                <ul
                  aria-busy={refreshing}
                  className={`flex flex-col gap-3 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
                >
                  {list.items.map((item, index) => (
                    <NotificationItem key={item.id} item={item} index={index} onOpen={handleOpen} />
                  ))}
                </ul>
              )}

              {list.status === 'ready' && list.items.length > 0 && (
                <div className="mt-6 flex flex-col items-center gap-3">
                  {list.moreError && (
                    <p role="alert" className="text-sm text-[#a84300]">
                      {list.moreError}
                    </p>
                  )}

                  {list.hasMore ? (
                    <button type="button" onClick={list.loadMore} disabled={list.loadingMore} className={`${secondaryButton} min-w-48 px-6 py-2.5`}>
                      {list.loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                      {list.loadingMore ? 'Loading...' : list.moreError ? 'Try again' : 'Load more'}
                    </button>
                  ) : (
                    <p className="text-sm text-text-muted">That is everything.</p>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}