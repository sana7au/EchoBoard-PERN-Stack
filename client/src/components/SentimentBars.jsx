import { SENTIMENTS } from '../lib/feed.js'

// The split of a building's feedback by sentiment. stats: { posts, positive, neutral, negative }.
export default function SentimentBars({ stats }) {
  if (stats.posts === 0) return null

  return (
    <ul className="space-y-2.5">
      {SENTIMENTS.map((item) => {
        const Icon = item.icon
        const count = stats[item.value]
        const percent = Math.round((count / stats.posts) * 1000) / 10

        return (
          <li key={item.value}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-text-main">
                <Icon size={15} aria-hidden="true" style={{ color: item.color }} />
                {item.label}
              </span>
              <span className="tabular-nums text-text-muted">
                {count} · {percent}%
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#efe9db]">
              <div
                role="progressbar"
                aria-label={item.label}
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out"
                style={{ width: `${percent}%`, backgroundColor: item.color }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}