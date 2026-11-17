import { LIMITS } from '../lib/postForm.js'

// Circular progress for the 1000 character limit. The state is also written in words, never color alone.
export default function CharacterRing({ count, max = LIMITS.contentMax, min = LIMITS.contentMin }) {
  const size = 44
  const stroke = 5
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = Math.min(1, count / max)
  const remaining = max - count

  let color = '#0f766e'
  let note = ''

  if (count === 0) {
    color = '#d8d2c3'
  } else if (count < min) {
    color = '#E69F00'
    note = `${min - count} more to go`
  } else if (remaining <= 50) {
    color = '#D55E00'
    note = remaining === 0 ? 'Limit reached' : `${remaining} left`
  } else if (remaining <= 150) {
    color = '#E69F00'
    note = `${remaining} left`
  }

  return (
    <div className="flex items-center gap-3">
      <div
        role="img"
        aria-label={`${count} of ${max} characters used`}
        className="relative h-11 w-11 shrink-0"
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#efe9db" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ratio)}
            className="motion-safe:transition-all motion-safe:duration-200"
          />
        </svg>
        {remaining <= 99 && count > 0 && (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-text-main"
          >
            {remaining}
          </span>
        )}
      </div>

      <div className="text-xs leading-tight text-text-muted">
        <p className="font-medium text-text-main">
          {count} / {max}
        </p>
        <p aria-live="polite" className="h-4">
          {note}
        </p>
      </div>
    </div>
  )
}