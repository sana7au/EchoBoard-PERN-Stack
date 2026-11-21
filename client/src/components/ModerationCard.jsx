import { Ban, CircleCheck, CircleX, Flag, Hourglass, LoaderCircle, MapPin, Star } from 'lucide-react'
import { CATEGORY_BY_VALUE, formatDateTime, timeAgo } from '../lib/feed.js'
import SentimentChip from './SentimentChip.jsx'

const actionBase =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

const approveButton = `${actionBase} bg-deep-teal text-white hover:bg-ink-teal focus-visible:outline-bright-teal`
const rejectButton = `${actionBase} border-2 border-deep-teal bg-white text-deep-teal hover:bg-mist focus-visible:outline-bright-teal`
const banButton = `${actionBase} bg-[#a84300] text-white hover:bg-[#8a3600] focus-visible:outline-[#D55E00]`

// kind: 'held' or 'reported'. The staff member never sees who wrote the post, only the text and why it is here.
export default function ModerationCard({ kind, item, leaving = false, busy = false, onApprove, onReject, onBan }) {
  const category = CATEGORY_BY_VALUE[item.category] || CATEGORY_BY_VALUE.other
  const CategoryIcon = category.icon

  const place = [item.buildingName, item.floor && `Floor ${item.floor}`, item.room && `Room ${item.room}`]
    .filter(Boolean)
    .join(', ')

  const disabled = busy || leaving

  return (
    <article className={`lp-card p-5 ${leaving ? 'mod-leave' : ''}`} aria-busy={busy}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <CategoryIcon size={14} aria-hidden="true" />
          {category.label}
        </span>
        <h2 className="min-w-0 wrap-break-word text-sm font-semibold text-ink-teal">{item.target}</h2>
        <SentimentChip sentiment={item.sentiment} className="ml-auto" />
      </header>

      <div role="img" aria-label={`Rated ${item.rating} out of 5`} className="mt-3 flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((value) => (
          <Star
            key={value}
            size={16}
            aria-hidden="true"
            className={value <= item.rating ? 'text-[#E69F00]' : 'text-[#d8d2c3]'}
            fill={value <= item.rating ? 'currentColor' : 'none'}
          />
        ))}
      </div>

      <p className="mt-3 whitespace-pre-line wrap-break-word text-[15px] leading-relaxed text-text-main">{item.content}</p>

      {place && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-text-muted">
          <MapPin size={15} aria-hidden="true" className="shrink-0" />
          {place}
        </p>
      )}

      {kind === 'held' && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#fdf3dc] p-3 text-sm text-[#7a5200]">
          <Hourglass size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Why it is held: </span>
            {item.holdReason || 'Waiting for a moderator.'}
          </span>
        </p>
      )}

      {kind === 'reported' && (
        <div className="mt-3 rounded-xl bg-[#fbece1] p-3 text-sm text-[#a84300]">
          <p className="flex items-center gap-2 font-semibold">
            <Flag size={15} aria-hidden="true" className="shrink-0" />
            {item.reportCount} open {item.reportCount === 1 ? 'report' : 'reports'}
          </p>
          {item.reasons.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-text-main">
              {item.reasons.map((reason, index) => (
                <li key={index} className="wrap-break-word">
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[#efe9db] pt-3">
        <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)} className="text-sm text-text-muted">
          Posted {timeAgo(item.createdAt)}
        </time>

        {item.sameAuthorHeld > 0 && (
          <span className="text-xs text-text-muted">
            {item.sameAuthorHeld} more held {item.sameAuthorHeld === 1 ? 'post' : 'posts'} from the same pseudonym
          </span>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onApprove(item)} disabled={disabled} className={approveButton}>
            {busy ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <CircleCheck size={15} aria-hidden="true" />}
            {kind === 'held' ? 'Approve' : 'Keep post'}
          </button>
          <button type="button" onClick={() => onReject(item)} disabled={disabled} className={rejectButton}>
            <CircleX size={15} aria-hidden="true" />
            Reject
          </button>
          <button type="button" onClick={() => onBan(item)} disabled={disabled} className={banButton}>
            <Ban size={15} aria-hidden="true" />
            Ban pseudonym
          </button>
        </div>
      </footer>
    </article>
  )
}