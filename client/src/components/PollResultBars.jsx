import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'

// The results as bars. Each bar grows from 0 when the poll opens on screen, and slides to its new width
// every time a live update arrives (the width transition does the animating).
// options: the poll's options. results: visible results. myOptionIds: what this person chose (or []).
export default function PollResultBars({ options, results, myOptionIds = [] }) {
  const [ready, setReady] = useState(false)

  // Bars start at 0 and move to their value on the next frame, so the first view animates too
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const byId = new Map(results.options.map((row) => [row.id, row]))
  const top = Math.max(0, ...results.options.map((row) => row.votes))
  const leaders = results.options.filter((row) => row.votes === top && top > 0)
  const leaderId = leaders.length === 1 ? leaders[0].id : null

  return (
    <div>
      <ul className="space-y-4">
        {options.map((option) => {
          const row = byId.get(option.id)
          const votes = row ? row.votes : 0
          const percent = row ? row.percent : 0
          const mine = myOptionIds.includes(option.id)
          const isLeader = option.id === leaderId

          return (
            <li key={option.id}>
              <div className="flex items-start justify-between gap-3 text-sm">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="wrap-break-word font-semibold text-text-main">{option.text}</span>
                  {mine && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5f0] px-2 py-0.5 text-xs font-semibold text-[#00694d]">
                      <CircleCheck size={12} aria-hidden="true" />
                      Your vote
                    </span>
                  )}
                  {isLeader && (
                    <span className="rounded-full bg-vanilla px-2 py-0.5 text-xs font-semibold text-ink-teal">Leading</span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-text-muted">
                  <span key={votes} className="poll-count-in inline-block font-semibold text-text-main">
                    {votes}
                  </span>{' '}
                  {votes === 1 ? 'vote' : 'votes'} · {percent}%
                </span>
              </div>

              <div className="mt-1.5 h-3.5 overflow-hidden rounded-full bg-[#efe9db]">
                <div
                  role="progressbar"
                  aria-label={option.text}
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out ${
                    isLeader ? 'bg-deep-teal' : 'bg-bright-teal'
                  }`}
                  style={{ width: `${ready ? percent : 0}%` }}
                />
              </div>
            </li>
          )
        })}
      </ul>

      {results.totalVotes === 0 && <p className="mt-4 text-sm text-text-muted">No votes yet.</p>}
    </div>
  )
}