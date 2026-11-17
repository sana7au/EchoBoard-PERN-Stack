import { Check } from 'lucide-react'
import { STEPS } from '../lib/postForm.js'

// Three-step progress with a line that fills as the person moves forward.
export default function FormStepper({ current }) {
  return (
    <ol className="flex items-start" aria-label="Progress">
      {STEPS.map((step, index) => {
        const done = step.id < current
        const active = step.id === current

        return (
          <li
            key={step.id}
            aria-current={active ? 'step' : undefined}
            className={`relative flex flex-1 flex-col items-center ${index === STEPS.length - 1 ? 'flex-none' : ''}`}
          >
            {index < STEPS.length - 1 && (
              <span aria-hidden="true" className="absolute left-1/2 top-4 h-0.5 w-full bg-[#e7e1d3]">
                <span
                  className="block h-full bg-deep-teal motion-safe:transition-all motion-safe:duration-300"
                  style={{ width: done ? '100%' : '0%' }}
                />
              </span>
            )}

            <span
              className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold motion-safe:transition-colors ${
                done || active
                  ? 'border-deep-teal bg-deep-teal text-white'
                  : 'border-[#e7e1d3] bg-white text-text-muted'
              }`}
            >
              {done ? <Check size={16} aria-hidden="true" /> : step.id}
            </span>
            <span className={`mt-1.5 text-xs font-semibold ${active ? 'text-ink-teal' : 'text-text-muted'}`}>
              {step.label}
              <span className="sr-only">{done ? ' (done)' : active ? ' (current step)' : ''}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}