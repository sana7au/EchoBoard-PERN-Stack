import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CircleAlert, Eraser, Inbox, LoaderCircle, RotateCcw, SearchX } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { CATEGORIES } from '../lib/feed.js'
import { ISSUE_TABS } from '../lib/issues.js'
import { useIssues } from '../lib/useIssues.js'
import { useIssueMeToo } from '../lib/useIssueMeToo.js'
import IssueCard from '../components/IssueCard.jsx'
import { Skeleton } from '../components/Skeleton.jsx'

const CATEGORY_VALUES = CATEGORIES.map((item) => item.value)

const chipBase =
  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

function Chip({ active, onClick, icon: Icon, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`${chipBase} ${
        active
          ? 'border-deep-teal bg-deep-teal text-white'
          : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
      }`}
    >
      {Icon && <Icon size={15} aria-hidden="true" />}
      {children}
    </button>
  )
}

function IssueCardSkeleton() {
  return (
    <div className="lp-card p-5" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="ml-auto h-6 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-5 w-full" />
      <Skeleton className="mt-2 h-5 w-2/3" />
      <Skeleton className="mt-3 h-4 w-40" />
      <div className="mt-5 grid grid-cols-3 gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
      <div className="mt-5 flex items-center gap-2 border-t border-[#efe9db] pt-3">
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="ml-auto h-8 w-24 rounded-full" />
      </div>
    </div>
  )
}

// The issues list. All issues, In progress, Wall of fixes and Most supported are four real pages
// (/issues, /issues/in-progress, /issues/fixes, /issues/top). The category filter lives in the address bar.
export default function Issues() {
  const location = useLocation()
  const { user, loading: authLoading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const tab = ISSUE_TABS.find((item) => item.path === location.pathname) || ISSUE_TABS[0]

  const categoryParam = searchParams.get('category')
  const category = CATEGORY_VALUES.includes(categoryParam) ? categoryParam : ''

  // The list waits for the session check, so it loads once with the right viewer (for the "you said me too" marks)
  const list = useIssues({
    status: tab.status,
    sort: tab.sort,
    category,
    viewer: user ? user.id : '',
    enabled: !authLoading
  })

  const meToo = useIssueMeToo(list.patchIssue)

  const setCategory = (value) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set('category', value)
        else next.delete('category')
        return next
      },
      { replace: true }
    )
  }

  const refreshing = list.status === 'refreshing'

  const summary =
    list.status === 'loading'
      ? 'Loading issues...'
      : list.status === 'error'
        ? ''
        : `Showing ${list.issues.length} of ${list.total} ${list.total === 1 ? 'issue' : 'issues'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Campus issues</h1>
          <p className="mt-2 max-w-xl text-text-muted">
            Similar feedback is grouped into one issue, so nothing gets lost. Follow an issue from the first report to
            the fix.
          </p>
        </header>

        {/* Tabs. They are links to real pages, so the address bar and the Issues menu always agree. */}
        <nav aria-label="Issue tabs" className="mt-6 flex gap-2 overflow-x-auto border-b border-[#e7e1d3]">
          {ISSUE_TABS.map((item) => {
            const active = item.key === tab.key

            return (
              <Link
                key={item.key}
                to={{ pathname: item.path, search: location.search }}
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
        {tab.intro && <p className="mt-4 rounded-xl bg-vanilla p-3 text-sm text-text-main">{tab.intro}</p>}
        {/* Category filter. The chips scroll sideways on phones, so the page height never changes. */}
        <div role="group" aria-label="Filter by category" className="mt-4 flex gap-2 overflow-x-auto pb-1">
          <Chip active={!category} onClick={() => setCategory('')}>
            All categories
          </Chip>
          {CATEGORIES.map((item) => (
            <Chip
              key={item.value}
              active={category === item.value}
              icon={item.icon}
              onClick={() => setCategory(category === item.value ? '' : item.value)}
            >
              {item.label}
            </Chip>
          ))}
        </div>

        <div className="mt-3 flex h-8 items-center justify-between gap-3">
          <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
            {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            {refreshing ? 'Updating...' : summary}
          </p>

          {category && (
            <button
              type="button"
              onClick={() => setCategory('')}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <Eraser size={15} aria-hidden="true" />
              Clear filter
            </button>
          )}
        </div>

        {/* The list keeps a minimum height, so switching tabs does not make the page jump */}
        <section aria-label={`${tab.label}`} className="mt-3 min-h-[50vh]">
          {list.status === 'loading' && (
            <div className="flex flex-col gap-4" role="status" aria-label="Loading issues">
              {Array.from({ length: 3 }, (_, index) => (
                <IssueCardSkeleton key={index} />
              ))}
            </div>
          )}

          {list.status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the issues</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{list.error}</p>
              <button
                type="button"
                onClick={list.reload}
                className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {list.status === 'ready' && list.issues.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              {category ? (
                <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
              ) : (
                <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
              )}
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                {category ? 'No issue matches this category' : tab.emptyTitle}
              </h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {category ? 'Try another category or clear the filter.' : tab.emptyText}
              </p>
              {category && (
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
                >
                  <Eraser size={15} aria-hidden="true" />
                  Clear filter
                </button>
              )}
            </div>
          )}

          {list.issues.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`flex flex-col gap-4 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {list.issues.map((issue, index) => (
                <IssueCard key={issue.id} issue={issue} index={index} onMeToo={meToo} />
              ))}
            </div>
          )}

          {list.status === 'ready' && list.issues.length > 0 && (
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
                  className="inline-flex min-w-48 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-6 py-2.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70"
                >
                  {list.loadingMore && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
                  {list.loadingMore ? 'Loading...' : list.moreError ? 'Try again' : 'Load more issues'}
                </button>
              ) : (
                <p className="text-sm text-text-muted">That is every issue in this list.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}