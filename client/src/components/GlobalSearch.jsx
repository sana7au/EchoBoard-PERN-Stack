import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CircleAlert, ListChecks, LoaderCircle, MessageSquareText, Search, Vote } from 'lucide-react'
import { api } from '../lib/api.js'
import { CATEGORY_BY_VALUE } from '../lib/feed.js'
import Modal from './Modal.jsx'
import PollStatusChip from './PollStatusChip.jsx'
import SentimentChip from './SentimentChip.jsx'
import StatusBadge from './StatusBadge.jsx'

// Global search: one box that finds feedback, issues, polls and buildings (GET /api/search).
// Opened from the search icon in the navigation bar, or with the / key or Ctrl+K from any page.

const MIN_LENGTH = 2

const rowClass =
  'flex flex-col gap-1.5 rounded-xl p-3 transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

function Group({ icon: Icon, title, count, children }) {
  if (count === 0) return null

  return (
    <section aria-label={title} className="mt-4">
      <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wide text-text-muted">
        <Icon size={15} aria-hidden="true" />
        {title}
      </h3>
      <ul className="mt-1">{children}</ul>
    </section>
  )
}

export default function GlobalSearch({ onClose }) {
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('') // the text the search really ran for (after the typing pause)
  const [result, setResult] = useState({ term: '', data: null, error: '' })

  // Wait for a short pause in typing before asking the server
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (term.length < MIN_LENGTH) return undefined

    const controller = new AbortController()

    api(`/search?q=${encodeURIComponent(term)}`, { signal: controller.signal, silent: true })
      .then((data) => setResult({ term, data, error: '' }))
      .catch((error) => {
        if (error.name === 'AbortError') return
        setResult({ term, data: null, error: error.message })
      })

    return () => controller.abort()
  }, [term])

  const typed = query.trim()
  const tooShort = typed.length < MIN_LENGTH
  const searching = !tooShort && (typed !== term || result.term !== term)
  const data = !tooShort && !searching ? result.data : null
  const failed = !tooShort && !searching && result.error

  return (
    <Modal titleId="global-search-title" title="Search EchoBoard" icon={Search} onClose={onClose} size="lg">
      <div className="relative">
        <label htmlFor="global-search-input" className="sr-only">
          Search feedback, issues, polls and buildings
        </label>
        <Search
          size={18}
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          id="global-search-input"
          type="search"
          data-autofocus=""
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={100}
          autoComplete="off"
          placeholder="Try library, wifi or CS-332"
          className="h-12 w-full rounded-full border border-[#e7e1d3] bg-off-white pl-11 pr-4 text-text-main placeholder:text-text-muted/70 focus:border-deep-teal focus:outline-none focus:ring-2 focus:ring-bright-teal/60"
        />
      </div>

      <div aria-live="polite" className="mt-2 min-h-24">
        {tooShort && (
          <p className="px-1 py-6 text-center text-sm text-text-muted">
            Type at least {MIN_LENGTH} letters. Tip: press <kbd className="rounded bg-mist px-1.5 py-0.5">/</kbd> on any
            page to open search.
          </p>
        )}

        {searching && (
          <p role="status" className="flex items-center justify-center gap-2 px-1 py-6 text-sm text-text-muted">
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
            Searching...
          </p>
        )}

        {failed && (
          <p role="alert" className="flex items-start justify-center gap-2 px-1 py-6 text-sm text-[#a84300]">
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {result.error}
          </p>
        )}

        {data && data.total === 0 && (
          <p className="px-1 py-6 text-center text-sm text-text-muted">
            Nothing matches <strong className="text-ink-teal">{data.query}</strong>. Try a shorter or different word.
          </p>
        )}

        {data && data.total > 0 && (
          <div className="max-h-[55svh] overflow-y-auto pr-1">
            <Group icon={MessageSquareText} title="Feedback" count={data.posts.length}>
              {data.posts.map((post) => {
                const category = CATEGORY_BY_VALUE[post.category] || CATEGORY_BY_VALUE.other

                return (
                  <li key={post.id}>
                    <Link to={`/feedback?post=${post.id}`} onClick={onClose} className={rowClass}>
                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-teal">
                        {category.label}: {post.target}
                        <SentimentChip sentiment={post.sentiment} />
                      </span>
                      <span className="wrap-break-word text-sm text-text-muted">{post.snippet}</span>
                    </Link>
                  </li>
                )
              })}
            </Group>

            <Group icon={ListChecks} title="Issues" count={data.issues.length}>
              {data.issues.map((issue) => (
                <li key={issue.id}>
                  <Link to={`/issues/${issue.id}`} onClick={onClose} className={rowClass}>
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={issue.status} />
                      <span className="wrap-break-word text-sm font-semibold text-ink-teal">{issue.title}</span>
                    </span>
                    {issue.buildingName && <span className="text-sm text-text-muted">{issue.buildingName}</span>}
                  </Link>
                </li>
              ))}
            </Group>

            <Group icon={Vote} title="Polls" count={data.polls.length}>
              {data.polls.map((poll) => (
                <li key={poll.id}>
                  <Link to={`/polls/${poll.id}`} onClick={onClose} className={rowClass}>
                    <span className="flex flex-wrap items-center gap-2">
                      <PollStatusChip status={poll.status} />
                      <span className="wrap-break-word text-sm font-semibold text-ink-teal">{poll.question}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </Group>

            <Group icon={Building2} title="Buildings" count={data.buildings.length}>
              {data.buildings.map((building) => (
                <li key={building.id}>
                  <Link to={`/map?building=${building.id}`} onClick={onClose} className={rowClass}>
                    <span className="text-sm font-semibold text-ink-teal">
                      {building.name} <span className="font-normal text-text-muted">({building.code})</span>
                    </span>
                  </Link>
                </li>
              ))}
            </Group>
          </div>
        )}
      </div>
    </Modal>
  )
}