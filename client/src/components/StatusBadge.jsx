import { ISSUE_STATUS_STYLES } from '../lib/issues.js'

// Open, Acknowledged, In progress or Resolved. Always an icon and a word, never color alone.
export default function StatusBadge({ status, className = '' }) {
  const style = ISSUE_STATUS_STYLES[status] || ISSUE_STATUS_STYLES.open
  const Icon = style.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}
      style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
    >
      <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
      <span className="sr-only">Status: </span>
      {style.label}
    </span>
  )
}