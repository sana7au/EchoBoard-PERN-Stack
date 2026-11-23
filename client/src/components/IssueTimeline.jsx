import { formatDateTime, timeAgo } from '../lib/feed.js'
import { ISSUE_STATUS_STYLES, TIMELINE_KINDS, buildTimeline, formatDuration } from '../lib/issues.js'

// The accountability timeline: every step of an issue in order, with the response time and the resolution time on top.
//   data: { issue, history, responses } from GET /api/issues/:id
// Each entry has an icon AND words, never color alone. Entries slide in one after another (reduced motion turns it off).
export default function IssueTimeline({ data }) {
  const { issue } = data
  const events = buildTimeline(data)
  const firstAt = Date.parse(issue.stats.firstReportedAt)
  const { responseTimeMs, resolutionTimeMs } = issue.timeline

  return (
    <section className="lp-card mt-4 p-5 sm:p-6" aria-labelledby="timeline-title">
      <h2 id="timeline-title" className="font-heading text-lg font-bold text-ink-teal">
        Accountability timeline
      </h2>
      <p className="mt-1 text-xs text-text-muted">Every step from the first report to the fix, in order.</p>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-mist p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Response time</dt>
          <dd className="mt-1 font-semibold text-ink-teal">
            {responseTimeMs === null ? (
              <span className="font-normal text-text-muted">Not acknowledged yet</span>
            ) : (
              formatDuration(responseTimeMs)
            )}
          </dd>
        </div>
        <div className="rounded-xl bg-mist p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Resolution time</dt>
          <dd className="mt-1 font-semibold text-ink-teal">
            {resolutionTimeMs === null ? (
              <span className="font-normal text-text-muted">Not resolved yet</span>
            ) : (
              formatDuration(resolutionTimeMs)
            )}
          </dd>
        </div>
      </dl>

      <ol className="mt-5">
        {events.map((event, index) => {
          const isLast = index === events.length - 1
          const style = event.kind === 'status' ? ISSUE_STATUS_STYLES[event.status] : TIMELINE_KINDS[event.kind]
          const Icon = style.icon
          const color = style.color

          // How long after the first report this step happened (only for the steps of the university)
          const gap = event.kind === 'status' || event.kind === 'response' ? Date.parse(event.at) - firstAt : null

          return (
            <li key={event.key} className="tl-in relative flex gap-3 pb-6 last:pb-0" style={{ '--i': index }}>
              {!isLast && (
                <span aria-hidden="true" className="absolute bottom-0 left-4 top-8 w-0.5 -translate-x-1/2 bg-[#e7e1d3]" />
              )}

              <span
                className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: color }}
              >
                <Icon size={15} aria-hidden="true" />
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-teal">{event.title}</p>

                <p className="text-xs text-text-muted">
                  <time dateTime={event.at} title={formatDateTime(event.at)}>
                    {timeAgo(event.at)}
                  </time>
                  {gap !== null && gap >= 0 && <span> · {formatDuration(gap)} after the first report</span>}
                </p>

                {event.text && <p className="mt-1 whitespace-pre-line wrap-break-word text-sm text-text-main">{event.text}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}