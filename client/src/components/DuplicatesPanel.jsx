import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, Inbox, Layers, LoaderCircle, MapPin, RotateCcw, Scissors } from 'lucide-react'
import { useToast } from './Toast.jsx'
import { useDuplicates } from '../lib/useDuplicates.js'
import StatusBadge from './StatusBadge.jsx'
import MergeIssuesModal from './MergeIssuesModal.jsx'
import { FeedSkeleton } from './Skeleton.jsx'

const primaryButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// The score in words as well as a number, so it is never read from a bar alone
function levelOf(similarity) {
  if (similarity >= 0.6) return 'Very likely the same problem'
  if (similarity >= 0.4) return 'Likely the same problem'
  return 'Possibly the same problem'
}

function IssueBox({ label, issue, tint }) {
  return (
    <div className="min-w-0 rounded-xl p-3" style={{ backgroundColor: tint }}>
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</p>

      <h3 className="mt-1 wrap-break-word text-sm font-bold leading-snug text-ink-teal">
        <Link
          to={`/issues/${issue.id}`}
          className="rounded transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
        >
          {issue.title}
        </Link>
      </h3>

      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <StatusBadge status={issue.status} />
        <span>
          <span className="font-semibold tabular-nums text-text-main">{issue.reports}</span>{' '}
          {issue.reports === 1 ? 'report' : 'reports'}
        </span>
      </p>

      <p className="mt-2 flex items-center gap-1.5 text-xs text-text-muted">
        <MapPin size={13} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 wrap-break-word">{issue.buildingName || issue.target}</span>
      </p>

      <Link
        to={`/issues/${issue.id}`}
        className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-deep-teal transition hover:bg-white focus-visible:outline-2 focus-visible:outline-deep-teal"
      >
        <Scissors size={13} aria-hidden="true" />
        Review posts to split
        <span className="sr-only"> in {issue.title}</span>
      </Link>
    </div>
  )
}

function PairCard({ pair, onMerge }) {
  const percent = Math.round(pair.similarity * 100)

  return (
    <article className="lp-card p-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-heading text-2xl font-bold tabular-nums text-ink-teal">{percent}%</span>
        <span className="text-sm font-semibold text-ink-teal">similar</span>
        <span className="rounded-full bg-vanilla px-2.5 py-1 text-xs font-semibold text-ink-teal">{levelOf(pair.similarity)}</span>
      </header>

      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#efe9db]">
        <div
          role="progressbar"
          aria-label="Similarity"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-full rounded-full bg-deep-teal motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>

      {pair.keywords.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Matching words</span>
          {pair.keywords.map((word) => (
            <span key={word} className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold text-ink-teal">
              {word}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <IssueBox label="Stays (more reports)" issue={pair.keep} tint="#e6f6f4" />
        <IssueBox label="Merges into it" issue={pair.merge} tint="#f6e9c9" />
      </div>

      <footer className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#efe9db] pt-3">
        <button type="button" onClick={() => onMerge(pair)} className={primaryButton}>
          <Layers size={15} aria-hidden="true" />
          Merge
        </button>
        <p className="text-xs text-text-muted">
          Not the same problem? Leave it. Only part of an issue is different? Open it and split those posts out.
        </p>
      </footer>
    </article>
  )
}

// The Duplicates tab of the Staff Console: pairs of issues that may be the same problem,
// with the similarity score, the matching words and a Merge button (the split is on the issue page).
export default function DuplicatesPanel() {
  const toast = useToast()
  const list = useDuplicates()
  const [dialog, setDialog] = useState(null)

  const refreshing = list.status === 'refreshing'

  const handleDone = (data) => {
    toast(data.message, 'success')
    list.reload()
  }

  const summary =
    list.status === 'loading'
      ? 'Looking for duplicates...'
      : list.status === 'error'
        ? ''
        : `${list.total} likely ${list.total === 1 ? 'duplicate' : 'duplicates'}${list.total > list.pairs.length ? `, showing the first ${list.pairs.length}` : ''}`

  return (
    <div>
      <p className="text-sm text-text-muted">
        Issues of the same building or target whose posts use similar words. A pair appears from{' '}
        {Math.round(list.minSimilarity * 100)}% similarity. Check the matching words before you merge.
      </p>

      <div className="mt-4 flex h-8 items-center">
        <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
          {refreshing && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
          {refreshing ? 'Updating...' : summary}
        </p>
      </div>

      <div className="mt-3">
        {list.status === 'loading' && <FeedSkeleton count={2} />}

        {list.status === 'error' && (
          <div role="alert" className="lp-card flex flex-col items-center p-10 text-center">
            <CircleAlert size={32} aria-hidden="true" className="text-[#D55E00]" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Could not load the duplicates</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">{list.error}</p>
            <button type="button" onClick={list.reload} className={`${secondaryButton} mt-5`}>
              <RotateCcw size={15} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        {list.status === 'ready' && list.pairs.length === 0 && (
          <div className="lp-card flex flex-col items-center p-10 text-center">
            <Inbox size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">No likely duplicates</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              When two open issues look like the same problem, they show up here.
            </p>
          </div>
        )}

        {list.pairs.length > 0 && (
          <div
            aria-busy={refreshing}
            className={`flex flex-col gap-4 transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}
          >
            {list.pairs.map((pair) => (
              <PairCard key={pair.id} pair={pair} onMerge={setDialog} />
            ))}
          </div>
        )}
      </div>

      {dialog && (
        <MergeIssuesModal pair={dialog} onClose={() => setDialog(null)} onDone={handleDone} onStale={list.reload} />
      )}
    </div>
  )
}