import { CalendarClock, Clock, Eye, EyeOff } from 'lucide-react'
import { TARGET_ICONS, TYPE_INFO } from '../lib/polls.js'
import { formatDateTime } from '../lib/feed.js'
import PollStatusChip from './PollStatusChip.jsx'
import VotePanel from './VotePanel.jsx'

const noop = () => {}

// A live preview of the poll the staff member is creating, shown as voters will see it.
// preview: { question, type, options (text array), target: { type, label }, showLive, startsLater, opensAt, closesAt }
// opensAt and closesAt are ISO strings, or '' while the date is not valid yet.
export default function PollPreview({ preview }) {
  const TargetIcon = TARGET_ICONS[preview.target.type] || TARGET_ICONS.campus
  const type = TYPE_INFO[preview.type] || TYPE_INFO.single
  const TypeIcon = type.icon

  // Two grey placeholders keep the preview looking like a poll while the options are still empty
  const optionTexts = preview.options.length > 0 ? preview.options : ['Option 1', 'Option 2']
  const options = optionTexts.map((text, index) => ({ id: String(index), text }))

  return (
    <section className="lp-card p-5" aria-label="Poll preview">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Preview</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <PollStatusChip status={preview.startsLater ? 'upcoming' : 'open'} />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <TypeIcon size={13} aria-hidden="true" />
          {type.label}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-ink-teal">
          <TargetIcon size={13} aria-hidden="true" />
          {preview.target.label}
        </span>
      </div>

      <h2 className="mt-4 wrap-break-word font-heading text-xl font-bold leading-snug text-ink-teal">
        {preview.question || 'Your question appears here'}
      </h2>

      <div className="mt-3 space-y-1.5 text-sm text-text-muted">
        {preview.startsLater && (
          <p className="flex items-center gap-1.5">
            <CalendarClock size={15} aria-hidden="true" className="shrink-0" />
            {preview.opensAt ? `Opens ${formatDateTime(preview.opensAt)}` : 'Pick a start time'}
          </p>
        )}
        <p className="flex items-center gap-1.5">
          <Clock size={15} aria-hidden="true" className="shrink-0" />
          {preview.closesAt ? `Closes ${formatDateTime(preview.closesAt)}` : 'Pick a closing time'}
        </p>
        <p className="flex items-center gap-1.5">
          {preview.showLive ? (
            <Eye size={15} aria-hidden="true" className="shrink-0" />
          ) : (
            <EyeOff size={15} aria-hidden="true" className="shrink-0" />
          )}
          {preview.showLive ? 'Results are shown live while voting' : 'Results stay hidden until the poll closes'}
        </p>
      </div>

      <div className="mt-5 border-t border-[#efe9db] pt-4">
        <VotePanel
          poll={{ type: preview.type, options }}
          selected={[]}
          onToggle={noop}
          onSubmit={noop}
          submitting={false}
          interactive={false}
        />
      </div>

      <p className="mt-4 text-xs text-text-muted">
        Voters will also see results by department, but only for departments with at least 5 voters.
      </p>
    </section>
  )
}