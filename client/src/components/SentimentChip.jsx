import { SENTIMENT_BY_VALUE } from '../lib/feed.js'

// Sentiment is never shown by color alone: every chip has an icon and a text label.
export default function SentimentChip({ sentiment, className = '' }) {
  const style = SENTIMENT_BY_VALUE[sentiment] || SENTIMENT_BY_VALUE.neutral
  const Icon = style.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}
      style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
    >
      <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
      <span className="sr-only">Sentiment: </span>
      {style.label}
    </span>
  )
}