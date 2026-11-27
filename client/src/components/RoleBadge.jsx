import { ROLE_STYLES } from '../lib/roles.js'

// Guest, Student, Moderator or Admin. Always an icon and a word, never color alone.
export default function RoleBadge({ role, className = '' }) {
  const style = ROLE_STYLES[role] || ROLE_STYLES.guest
  const Icon = style.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}
      style={{ backgroundColor: style.tint, borderColor: style.color, color: style.text }}
    >
      <Icon size={14} aria-hidden="true" style={{ color: style.color }} />
      <span className="sr-only">Role: </span>
      {style.label}
    </span>
  )
}