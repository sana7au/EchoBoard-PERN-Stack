import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CircleAlert, Eraser, Inbox, LoaderCircle, RotateCcw, Search, SearchX, X } from 'lucide-react'
import { formatDateTime, timeAgo } from '../../lib/feed.js'
import { toLocalDate } from '../../lib/mapFilters.js'
import {
  ENTITY_LABELS,
  ENTITY_OPTIONS,
  actionLabel,
  auditInfo,
  auditNotes,
  auditSubject,
  countAuditFilters,
  readAuditFilters
} from '../../lib/audit.js'
import { useAuditLog } from '../../lib/useAuditLog.js'
import { Skeleton } from '../../components/Skeleton.jsx'

const selectClass =
  'h-11 w-full rounded-xl border border-[#e7e1d3] bg-white px-3 text-sm text-text-main focus:border-deep-teal focus:outline-2 focus:outline-bright-teal'

const labelClass = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-text-muted'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

function AuditRow({ entry, index }) {
  const info = auditInfo(entry.action)
  const Icon = info.icon
  const subject = auditSubject(entry)
  const notes = auditNotes(entry)
  const link = entry.entityType === 'issue' && entry.entityId ? `/issues/${entry.entityId}` : null

  return (
    <li className="lp-card feed-card feed-card-in p-4" style={{ '--i': index % 12 }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
          style={{ backgroundColor: info.tint, borderColor: info.color, color: info.text }}
        >
          <Icon size={14} aria-hidden="true" style={{ color: info.color }} />
          {info.label}
        </span>

        <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          {ENTITY_LABELS[entry.entityType] || entry.entityType}
        </span>

        <time dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)} className="ml-auto text-sm text-text-muted">
          {timeAgo(entry.createdAt)}
        </time>
      </div>

      {subject && <p className="mt-2 wrap-break-word text-sm font-semibold text-ink-teal">{subject}</p>}

      <p className="mt-1 text-sm text-text-muted">By {entry.actorEmail || 'a removed staff account'}</p>

      {notes.length > 0 && <p className="mt-1 wrap-break-word text-sm text-text-main">{notes.join('. ')}.</p>}

      {link && (
        <Link
          to={link}
          className="mt-2 inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
        >
          Open the issue
          <span className="sr-only"> ({subject})</span>
        </Link>
      )}
    </li>
  )
}

function AuditRowSkeleton() {
  return (
    <li className="lp-card p-4" aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="ml-auto h-4 w-20" />
      </div>
      <Skeleton className="mt-3 h-4 w-2/3" />
      <Skeleton className="mt-2 h-4 w-40" />
    </li>
  )
}

// The audit log page of the Staff Console (admin only, StaffLayout checks the role).
// Every approve, reject, ban, merge, split, status change, response and role change is listed, newest first.
// The log never shows who wrote a post: the server never stores an author in it.
export default function Audit() {
  const [searchParams, setSearchParams] = useSearchParams()

  const urlFilters = useMemo(() => readAuditFilters(searchParams), [searchParams])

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

  const filters = useMemo(() => ({ ...urlFilters, q }), [urlFilters, q])
  const log = useAuditLog(filters)

  const active = countAuditFilters(filters)
  const today = toLocalDate(Date.now())
  const refreshing = log.status === 'refreshing'

  const setParams = (changes) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)

        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }

        return next
      },
      { replace: true }
    )
  }

  // A start after the end (or an end before the start) moves the other date too, so the range is never backwards
  const changeFrom = (value) => {
    setParams(value && urlFilters.to && value > urlFilters.to ? { from: value, to: value } : { from: value })
  }

  const changeTo = (value) => {
    setParams(value && urlFilters.from && value < urlFilters.from ? { from: value, to: value } : { to: value })
  }

  const clearFilters = () => {
    setSearchText('')
    setQ('')
    setParams({ entity: '', action: '', from: '', to: '' })
  }

  // The selected action stays in the list even if the log has no such action
  const actionOptions = log.actions.includes(urlFilters.action) || !urlFilters.action ? log.actions : [...log.actions, urlFilters.action]

  const summary =
    log.status === 'loading'
      ? 'Loading the log...'
      : log.status === 'error'
        ? ''
        : `Showing ${log.entries.length} of ${log.total} ${log.total === 1 ? 'entry' : 'entries'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Audit log</h1>
          <p className="mt-2 max-w-2xl text-text-muted">
            Every staff action on record, newest first. The log shows the staff member and the target. It never shows
            who wrote a post.
          </p>
        </header>

        {/* Filters */}
        <section aria-label="Filters" className="lp-card mt-6 p-4 sm:p-5">
          <div className="relative">
            <label htmlFor="audit-search" className="sr-only">
              Search the audit log
            </label>
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              id="audit-search"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search by staff email, issue title or reason"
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

          <p className="mt-1 h-5 px-4 text-xs text-text-muted">
            {searchText.trim().length === 1 ? 'Type at least 2 characters to search.' : ''}
          </p>

          <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="audit-entity" className={labelClass}>
                About
              </label>
              <select
                id="audit-entity"
                value={urlFilters.entity}
                onChange={(event) => setParams({ entity: event.target.value })}
                className={selectClass}
              >
                <option value="">Everything</option>
                {ENTITY_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="audit-action" className={labelClass}>
                Action
              </label>
              <select
                id="audit-action"
                value={urlFilters.action}
                onChange={(event) => setParams({ action: event.target.value })}
                className={selectClass}
              >
                <option value="">Any action</option>
                {actionOptions.map((action) => (
                  <option key={action} value={action}>
                    {actionLabel(action)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="audit-from" className={labelClass}>
                From
              </label>
              <input
                id="audit-from"
                type="date"
                value={urlFilters.from}
                max={today}
                onChange={(event) => changeFrom(event.target.value)}
                className={selectClass}
              />
            </div>

            <div>
              <label htmlFor="audit-to" className={labelClass}>
                To
              </label>
              <input
                id="audit-to"
                type="date"
                value={urlFilters.to}
                max={today}
                onChange={(event) => changeTo(event.target.value)}
                className={selectClass}
              />
            </div>
          </div>
        </section>

        <div className="mt-4 flex h-8 items-center justify-between gap-3">
          <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
            {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            {refreshing ? 'Updating...' : summary}
          </p>

          {active > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <Eraser size={15} aria-hidden="true" />
              Clear filters
            </button>
          )}
        </div>

        {/* The list keeps a minimum height, so filtering does not make the page jump */}
        <section aria-label="Audit entries" className="mt-3 min-h-[50vh]">
          {log.status === 'loading' && (
            <ul role="status" aria-label="Loading the audit log" className="flex flex-col gap-3">
              {Array.from({ length: 4 }, (_, index) => (
                <AuditRowSkeleton key={index} />
              ))}
            </ul>
          )}

          {log.status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the audit log</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{log.error}</p>
              <button type="button" onClick={log.reload} className={`${secondaryButton} mt-5`}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {log.status === 'ready' && log.entries.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              {active > 0 ? (
                <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
              ) : (
                <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
              )}
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                {active > 0 ? 'No entry matches these filters' : 'Nothing on record yet'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {active > 0
                  ? 'Try another search or remove a filter.'
                  : 'Every approve, reject, ban, merge, split, status change, response and role change is listed here.'}
              </p>
            </div>
          )}

          {log.entries.length > 0 && (
            <ul
              aria-busy={refreshing}
              className={`flex flex-col gap-3 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {log.entries.map((entry, index) => (
                <AuditRow key={entry.id} entry={entry} index={index} />
              ))}
            </ul>
          )}

          {log.status === 'ready' && log.entries.length > 0 && (
            <div className="mt-6 flex flex-col items-center gap-3">
              {log.moreError && (
                <p role="alert" className="text-sm text-[#a84300]">
                  {log.moreError}
                </p>
              )}

              {log.hasMore ? (
                <button
                  type="button"
                  onClick={log.loadMore}
                  disabled={log.loadingMore}
                  className={`${secondaryButton} min-w-48 px-6 py-2.5 disabled:cursor-wait disabled:opacity-70`}
                >
                  {log.loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                  {log.loadingMore ? 'Loading...' : log.moreError ? 'Try again' : 'Load more entries'}
                </button>
              ) : (
                <p className="text-sm text-text-muted">That is every entry in this list.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}