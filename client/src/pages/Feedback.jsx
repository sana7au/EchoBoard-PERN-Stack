import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, CircleAlert, Eraser, Lock, LoaderCircle, Pencil, RotateCcw, Search, SearchX, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { api } from '../lib/api.js'
import { gateStatus } from '../lib/gates.js'
import { CATEGORIES, SENTIMENTS, SORT_OPTIONS } from '../lib/feed.js'
import { useFeed } from '../lib/useFeed.js'
import { useBuildings } from '../lib/useBuildings.js'
import { usePostActions } from '../lib/usePostActions.js'
import PostCard from '../components/PostCard.jsx'
import SortMenu from '../components/SortMenu.jsx'
import PostDrawer from '../components/PostDrawer.jsx'
import ReportModal from '../components/ReportModal.jsx'
import { FeedSkeleton } from '../components/Skeleton.jsx'

const CATEGORY_VALUES = CATEGORIES.map((item) => item.value)
const SENTIMENT_VALUES = SENTIMENTS.map((item) => item.value)
const SORT_VALUES = SORT_OPTIONS.map((item) => item.value)
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const chipBase =
  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

function Chip({ active, onClick, icon: Icon, iconColor, children }) {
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
      {Icon && (
        <Icon
          size={15}
          aria-hidden="true"
          style={!active && iconColor ? { color: iconColor } : undefined}
        />
      )}
      {children}
    </button>
  )
}

export default function Feedback() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading: authLoading, requireAction } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  // /feedback/top ("Most supported" in the menu) is the same page with the sort preset
  const isTopPage = location.pathname === '/feedback/top'
  const defaultSort = isTopPage ? 'top' : 'newest'

  // The URL is the single source of truth, so refresh, back and shared links all work
  const q = searchParams.get('q') || ''
  const categoryParam = searchParams.get('category')
  const sentimentParam = searchParams.get('sentiment')
  const sortParam = searchParams.get('sort')
  const postParam = searchParams.get('post')
  const buildingParam = searchParams.get('building')

  const category = CATEGORY_VALUES.includes(categoryParam) ? categoryParam : ''
  const sentiment = SENTIMENT_VALUES.includes(sentimentParam) ? sentimentParam : ''
  const sort = SORT_VALUES.includes(sortParam) ? sortParam : defaultSort
  const openId = postParam && UUID_PATTERN.test(postParam) ? postParam : ''
  // ?building= narrows the feed to one building (the campus map links here). A broken value is ignored.
  const buildingId = buildingParam && UUID_PATTERN.test(buildingParam) ? buildingParam : ''
  const buildings = useBuildings()
  const buildingName = (buildings.buildings.find((item) => item.id === buildingId) || {}).name || 'this building'

  const [searchText, setSearchText] = useState(q)
  const [syncedQ, setSyncedQ] = useState(q)

  // Keep the box in step when the URL changes by itself (back button, clear filters).
  // This is the "adjust state while rendering" pattern, so no effect is needed. Typing is left alone
  // because the box only changes when the URL value no longer matches what is typed.
  if (q !== syncedQ) {
    setSyncedQ(q)

    const typed = searchText.trim()
    const effective = typed.length >= 2 ? typed : ''

    if (effective !== q) setSearchText(q)
  }

  const setParams = useCallback(
    (changes, replace = false) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)

          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }

          return next
        },
        { replace }
      )
    },
    [setSearchParams]
  )

  // Debounced search: the URL changes 350 ms after typing stops. One character is too short for the API.
  useEffect(() => {
    const trimmed = searchText.trim()
    const next = trimmed.length >= 2 ? trimmed : ''

    if (next === q) return undefined

    const timer = setTimeout(() => setParams({ q: next }, true), 350)
    return () => clearTimeout(timer)
  }, [searchText, q, setParams])

  // The feed waits for the session check, so it loads once with the right viewer
  // (a signed-in student gets their own me-too and report marks).
   const { posts, status, error, hasMore, loadingMore, moreError, loadMore, reload, patchPost } = useFeed({
    q,
    category,
    sentiment,
    buildingId,
    sort,
    viewer: user ? user.id : '',
    enabled: !authLoading
  })

  // Post detail drawer (?post=<id>). A post that is on screen is used directly. A shared link to a post
  // that is not on screen is fetched on its own.
  const listPost = openId ? posts.find((post) => post.id === openId) : null
  const inList = Boolean(listPost)
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    if (!openId || inList || authLoading) return undefined

    const controller = new AbortController()

    api(`/posts/${openId}`, { silent: true, signal: controller.signal })
      .then((data) => setDetail({ id: openId, post: data.post, error: '' }))
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return
        setDetail({ id: openId, post: null, error: fetchError.message })
      })

    return () => controller.abort()
  }, [openId, inList, authLoading, user])

  const fetched = detail && detail.id === openId ? detail : null
  const drawerPost = listPost || (fetched ? fetched.post : null)
  const drawerError = fetched ? fetched.error : ''

  // One place that updates a post everywhere it is shown (card and drawer)
  const patchAny = useCallback(
    (id, changes) => {
      patchPost(id, changes)
      setDetail((current) =>
        current && current.post && current.post.id === id
          ? { ...current, post: { ...current.post, ...changes } }
          : current
      )
    },
    [patchPost]
  )

  const { meToo, report, reportTarget, closeReport, markReported } = usePostActions(patchAny)

  const openPost = (post) => setParams({ post: post.id })
  const closePost = () => setParams({ post: '' }, true)

  const hasFilters = Boolean(q || category || sentiment || buildingId)
  const refreshing = status === 'refreshing'
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label.toLowerCase()

   const clearFilters = () => {
    setSearchText('')
    setParams({ q: '', category: '', sentiment: '', building: '' })
  }

  const postLocked = gateStatus(user, 'post_feedback') !== 'ok'

  // After a gate login the pending action replays, so the person lands on the post form
  const handlePost = () => requireAction('post_feedback', () => navigate('/feedback/new'))

  const summary =
    status === 'loading'
      ? 'Loading feedback...'
      : status === 'error'
        ? ''
        : `Showing ${posts.length} ${posts.length === 1 ? 'post' : 'posts'}, ${sortLabel}${hasMore ? '. More available.' : '.'}`

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">
              {isTopPage ? 'Most supported feedback' : 'Campus feedback'}
            </h1>
            <p className="mt-2 max-w-xl text-text-muted">
              Anonymous feedback from verified students. Everyone can browse. Students can add their own voice.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePost}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
          >
            <Pencil size={16} aria-hidden="true" />
            Post feedback
            {postLocked && (
              <>
                <Lock size={14} aria-hidden="true" />
                <span className="sr-only">(locked)</span>
              </>
            )}
          </button>
        </header>

        {/* Search and sort */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="feed-search" className="sr-only">
              Search feedback
            </label>
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              id="feed-search"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search feedback or a target such as CS-332"
              maxLength={100}
              autoComplete="off"
              className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white pl-11 pr-11 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>

          <SortMenu value={sort} onChange={(value) => setParams({ sort: value === defaultSort ? '' : value })} />
        </div>

        <p className="mt-1.5 h-5 px-4 text-xs text-text-muted">
          {searchText.trim().length === 1 ? 'Type at least 2 characters to search.' : ''}
        </p>

        {/* Filter chips. They scroll sideways on phones so the page height never changes. */}
        <div className="mt-2 space-y-3">
          <div role="group" aria-label="Filter by category" className="flex gap-2 overflow-x-auto pb-1">
            <Chip active={!category} onClick={() => setParams({ category: '' })}>
              All categories
            </Chip>
            {CATEGORIES.map((item) => (
              <Chip
                key={item.value}
                active={category === item.value}
                icon={item.icon}
                onClick={() => setParams({ category: category === item.value ? '' : item.value })}
              >
                {item.label}
              </Chip>
            ))}
          </div>

          <div role="group" aria-label="Filter by sentiment" className="flex gap-2 overflow-x-auto pb-1">
            <Chip active={!sentiment} onClick={() => setParams({ sentiment: '' })}>
              Any sentiment
            </Chip>
            {SENTIMENTS.map((item) => (
              <Chip
                key={item.value}
                active={sentiment === item.value}
                icon={item.icon}
                iconColor={item.color}
                onClick={() => setParams({ sentiment: sentiment === item.value ? '' : item.value })}
              >
                {item.label}
              </Chip>
            ))}
          </div>
        </div>
        {buildingId && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-muted">Showing feedback for</span>
            <button
              type="button"
              onClick={() => setParams({ building: '' })}
              aria-label={`Remove the building filter: ${buildingName}`}
              className={`${chipBase} border-deep-teal bg-deep-teal text-white`}
            >
              <Building2 size={15} aria-hidden="true" />
              {buildingName}
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
        {/* Result line (fixed height, so it never pushes the cards around) */}
        <div className="mt-4 flex h-8 items-center justify-between gap-3">
          <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
            {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            {refreshing ? 'Updating...' : summary}
          </p>

          {hasFilters && (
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

        {/* The list keeps a minimum height, so changing a filter does not make the page jump */}
        <section aria-label="Feedback posts" className="mt-3 min-h-[60vh]">
          {status === 'loading' && <FeedSkeleton count={4} />}

          {status === 'error' && (
            <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
              <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the feed</h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">{error}</p>
              <button
                type="button"
                onClick={reload}
                className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && posts.length === 0 && (
            <div className="lp-card flex flex-col items-center p-10 text-center">
              <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
              <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">
                {hasFilters ? 'No feedback matches these filters' : 'No feedback yet'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {hasFilters
                  ? 'Try a different search or remove a filter.'
                  : 'Be the first to speak up. Your name is never shown.'}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-5 inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
                >
                  <Eraser size={15} aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>
          )}

          {posts.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`flex flex-col gap-4 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
            >
              {posts.map((post, index) => (
                <PostCard
                  key={post.id}
                  post={post}
                  index={index}
                  onMeToo={meToo}
                  onReport={report}
                  onOpen={openPost}
                />
              ))}
            </div>
          )}

          {status === 'ready' && posts.length > 0 && (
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
                  {loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Load more feedback'}
                </button>
              ) : (
                <p className="text-sm text-text-muted">You have reached the end of the feed.</p>
              )}
            </div>
          )}
        </section>
      </div>

      {openId && (
        <PostDrawer
          post={drawerPost}
          loading={!drawerPost && !drawerError}
          error={drawerError}
          onClose={closePost}
          onMeToo={meToo}
          onReport={report}
        />
      )}

      {reportTarget && <ReportModal post={reportTarget} onClose={closeReport} onReported={markReported} />}
    </main>
  )
}