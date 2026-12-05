import { Circle, CircleCheck } from 'lucide-react'
import { checkPassword } from '../lib/password.js'

// Colorblind-safe palette of the plan. The level is also written as a word and shown as 1 to 4 bars,
// and every rule has an icon and a text, so color is never the only signal.
const LEVELS = {
  weak: { label: 'Weak', bars: 1, color: '#D55E00' },
  fair: { label: 'Fair', bars: 2, color: '#E69F00' },
  good: { label: 'Good', bars: 3, color: '#0072B2' },
  strong: { label: 'Strong', bars: 4, color: '#009E73' }
}

// Live strength meter and rule checklist under the password field of the sign-up form.
// A password is accepted only when every rule is met (Good or Strong).
export default function PasswordStrength({ password, email, id }) {
  const result = checkPassword(password, email)
  const level = LEVELS[result.level]
  const typed = password.length > 0

  return (
    <div id={id} className="mt-2">
      <div className="flex items-center gap-3">
        <div
          role="img"
          aria-label={typed ? `Password strength: ${level.label}` : 'Password strength: nothing entered yet'}
          className="grid flex-1 grid-cols-4 gap-1.5"
        >
          {[1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className="h-1.5 rounded-full transition-colors duration-200"
              style={{ backgroundColor: typed && bar <= level.bars ? level.color : '#e7e1d3' }}
            />
          ))}
        </div>
        <p aria-live="polite" className="w-14 text-right text-xs font-semibold text-ink-teal">
          {typed ? level.label : ''}
        </p>
      </div>

      <ul className="mt-2 grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
        {result.rules.map((rule) => {
          const met = typed && rule.passed
          const Icon = met ? CircleCheck : Circle

          return (
            <li key={rule.id} className="flex items-start gap-1.5" style={{ color: met ? '#00694d' : '#5B6F6C' }}>
              <Icon size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                {rule.label}
                <span className="sr-only">{met ? ' (met)' : ' (not met yet)'}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}