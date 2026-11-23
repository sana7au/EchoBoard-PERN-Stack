import { Check } from 'lucide-react'
import { ISSUE_STATUS_ORDER, ISSUE_STATUS_STYLES } from '../lib/issues.js'

// Four-step progress: Open, Acknowledged, In progress, Resolved. The line fills step by step.
// Finished steps show a check, the current step shows its own status icon in its own color,
// and every step is also written in words, so color is never the only signal.
export default function IssueStepper({ status }) {
  const current = Math.max(0, ISSUE_STATUS_ORDER.indexOf(status))
  const lastIndex = ISSUE_STATUS_ORDER.length - 1

  return (
    <ol className="flex items-start" aria-label="Issue progress">
      {ISSUE_STATUS_ORDER.map((step, index) => {
        const done = index < current
        const active = index === current
        const style = ISSUE_STATUS_STYLES[step]
        const Icon = style.icon

        return (
          <li
            key={step}
            aria-current={active ? 'step' : undefined}
            className={`relative flex flex-1 flex-col items-center ${index === lastIndex ? 'flex-none' : ''}`}
          >
            {index < lastIndex && (
              <span aria-hidden="true" className="absolute left-1/2 top-4 h-0.5 w-full bg-[#e7e1d3]">
                <span
                  className="block h-full bg-deep-teal motion-safe:transition-all motion-safe:duration-500"
                  style={{ width: done ? '100%' : '0%' }}
                />
              </span>
            )}

            <span
              className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold motion-safe:transition-colors"
              style={
                done
                  ? { backgroundColor: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }
                  : active
                    ? { backgroundColor: style.color, borderColor: style.color, color: '#ffffff' }
                    : { backgroundColor: '#ffffff', borderColor: '#e7e1d3', color: '#5b6f6c' }
              }
            >
              {done ? <Check size={16} aria-hidden="true" /> : <Icon size={15} aria-hidden="true" />}
            </span>

            <span
              className={`mt-1.5 px-0.5 text-center text-[11px] leading-tight sm:text-xs ${
                active ? 'font-bold text-ink-teal' : 'font-semibold text-text-muted'
              }`}
            >
              {style.label}
              <span className="sr-only">{done ? ' (done)' : active ? ' (current step)' : ''}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}