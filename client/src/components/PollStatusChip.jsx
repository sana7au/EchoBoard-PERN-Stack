import { POLL_STATUS_STYLES } from '../lib/polls.js'

// Open, Upcoming or Completed. Always an icon and a word, never color alone.
export default function PollStatusChip({ status, className = '' }) {
  const style = POLL_STATUS_STYLES[status] || POLL_STATUS_STYLES.closed
  const Icon = style.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}
      style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
    >
      <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
      {style.label}
    </span>
  )
}