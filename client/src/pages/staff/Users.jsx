import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CircleAlert, Info, Inbox, LoaderCircle, RotateCcw, Search, SearchX, Users as UsersIcon, X } from 'lucide-react'
import { useToast } from '../../components/Toast.jsx'
import { formatDay } from '../../lib/issues.js'
import { ROLE_FILTERS, ROLE_VALUES } from '../../lib/roles.js'
import { useStaffUsers } from '../../lib/useStaffUsers.js'
import RoleBadge from '../../components/RoleBadge.jsx'
import ChangeRoleModal from '../../components/ChangeRoleModal.jsx'
import { Skeleton } from '../../components/Skeleton.jsx'

const chipBase =
  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-not-allowed disabled:opacity-50'

function UserCard({ user, index, onChange }) {
  return (
    <li className="lp-card feed-card feed-card-in p-4" style={{ '--i': index % 12 }}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-deep-teal text-base font-bold uppercase text-white"
        >
          {user.email.charAt(0)}
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 wrap-break-word text-sm font-semibold text-ink-teal">
            {user.email}
            {user.isYou && (
              <span className="rounded-full bg-vanilla px-2 py-0.5 text-[11px] font-bold text-ink-teal">You</span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-text-muted">
            {user.departmentName || 'No department'} · Joined {formatDay(user.createdAt)}
            {!user.isVerified && ' · Email not verified'}
          </p>
        </div>

        <RoleBadge role={user.role} />

        <button
          type="button"
          onClick={() => onChange(user)}
          disabled={!user.change.allowed}
          className={secondaryButton}
        >
          Change role
          <span className="sr-only"> for {user.email}</span>
        </button>
      </div>

      {!user.change.allowed && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-text-muted">
          <Info size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
          {user.change.why}
        </p>
      )}
    </li>
  )
}

function UserCardSkeleton() {
  return (
    <li className="lp-card p-4" aria-hidden="true">
      <div className="flex items-center gap-4">
        <Skeleton className="h-11 w-11 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-3.5 w-40" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
      </div>
    </li>
  )
}

// The Users and roles page of the Staff Console (admin only, StaffLayout checks the role).
export default function Users() {
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const roleParam = searchParams.get('role')
  const role = ROLE_VALUES.includes(roleParam) ? roleParam : ''

  // The search waits 350 ms after typing stops. One character is too short for the API.
  const [searchText, setSearchText] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    const trimmed = searchText.trim()
    const next = trimmed.length >= 2 ? trimmed : ''

    if (next === q) return undefined

    const timer = setTimeout(() => setQ(next), 350)
    return () => clearTimeout(timer)
  }, [searchText, q])

  const list = useStaffUsers({ q, role })
  const [target, setTarget] = useState(null)

  const setRole = (value) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set('role', value)
        else next.delete('role')
        return next
      },
      { replace: true }
    )
  }

  const handleDone = (data) => {
    toast(data.message, 'success')
    list.reload()
  }

  const totalUsers = list.counts.guest + list.counts.student + list.counts.moderator + list.counts.admin
  const refreshing = list.status === 'refreshing'
  const filtered = Boolean(q || role)

  const summary =
    list.status === 'loading'
      ? 'Loading accounts...'
      : list.status === 'error'
        ? ''
        : `Showing ${list.users.length} of ${list.total} ${list.total === 1 ? 'account' : 'accounts'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Users and roles</h1>
          <p className="mt-2 max-w-2xl text-text-muted">
            Search an email and press Change role to make a student a moderator or an admin. Only accounts with a
            verified university email can have a role above guest. Every change goes into the audit log.
          </p>
        </header>

        {/* Search */}
        <div className="relative mt-6">
          <label htmlFor="user-search" className="sr-only">
            Search accounts by email
          </label>
          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            id="user-search"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search by email, for example sana@students.au.edu.pk"
            maxLength={100}
            autoComplete="off"
            className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white pl-11 pr-11 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => {
                setSearchText('')
                setQ('')
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        <p className="mt-1.5 h-5 px-4 text-xs text-text-muted">
          {searchText.trim().length === 1 ? 'Type at least 2 characters to search.' : ''}
        </p>

        {/* Role filter with the real totals */}
        <div role="group" aria-label="Filter by role" className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {ROLE_FILTERS.map((item) => {
            const active = role === item.value
            const count = item.value ? list.counts[item.value] : totalUsers

            return (
              <button
                key={item.value || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => setRole(item.value)}
                className={`${chipBase} ${
                  active
                    ? 'border-deep-teal bg-deep-teal text-white'
                    : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
                }`}
              >
                {item.label}
                <span className={`rounded-full px-1.5 text-[11px] font-bold ${active ? 'bg-white text-deep-teal' : 'bg-mist text-ink-teal'}`}>
                  {count}
                </span>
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

        {/* The list keeps a minimum height, so filtering does not make the page jump */}
        <section aria-label="Accounts" className="mt-3 min-h-[50vh]">
          {list.status === 'loading' && (
            <ul role="status" aria-label="Loading accounts" className="flex flex-col gap-3">
              {Array.from({ length: 4 }, (_, index) => (
                <UserCardSkeleton key={index} />
              ))}
            </ul>
          )}

          {list.status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the accounts</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{list.error}</p>
              <button type="button" onClick={list.reload} className={`${secondaryButton} mt-5`}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {list.status === 'ready' && list.users.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              {filtered ? (
                <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
              ) : (
                <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
              )}
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                {filtered ? 'No account matches' : 'No accounts yet'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {filtered ? 'Check the email or choose another role filter.' : 'Run npm run db:reset to seed the demo accounts.'}
              </p>
            </div>
          )}

          {list.users.length > 0 && (
            <ul
              aria-busy={refreshing}
              className={`flex flex-col gap-3 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {list.users.map((user, index) => (
                <UserCard key={user.id} user={user} index={index} onChange={setTarget} />
              ))}
            </ul>
          )}

          {list.status === 'ready' && list.users.length > 0 && (
            <div className="mt-6 flex flex-col items-center gap-3">
              {list.moreError && (
                <p role="alert" className="text-sm text-[#a84300]">
                  {list.moreError}
                </p>
              )}

              {list.hasMore ? (
                <button
                  type="button"
                  onClick={list.loadMore}
                  disabled={list.loadingMore}
                  className={`${secondaryButton} min-w-48 px-6 py-2.5 disabled:cursor-wait disabled:opacity-70`}
                >
                  {list.loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                  {list.loadingMore ? 'Loading...' : list.moreError ? 'Try again' : 'Load more accounts'}
                </button>
              ) : (
                <p className="flex items-center gap-2 text-sm text-text-muted">
                  <UsersIcon size={15} aria-hidden="true" />
                  That is every account in this list.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {target && (
        <ChangeRoleModal user={target} onClose={() => setTarget(null)} onDone={handleDone} onStale={list.reload} />
      )}
    </main>
  )
}