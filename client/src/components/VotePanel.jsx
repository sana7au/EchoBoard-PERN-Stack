import { Lock, LoaderCircle, Vote } from 'lucide-react'
import { TYPE_INFO } from '../lib/polls.js'

// The options of an open poll and the Vote button.
//   interactive false: the poll has not started, so the options show but cannot be chosen
//   locked true: visitors and guests can look and choose, and the button opens the login window (a lock shows)
// The server checks everything again. The panel is only a convenience.
export default function VotePanel({ poll, selected, onToggle, onSubmit, submitting, interactive = true, locked = false }) {
  const single = poll.type === 'single'
  const info = TYPE_INFO[poll.type] || TYPE_INFO.single

  return (
    <fieldset disabled={!interactive || submitting} className="min-w-0">
      <legend className="text-sm font-semibold text-ink-teal">{info.hint}</legend>

      <div className="mt-3 space-y-2.5">
        {poll.options.map((option) => {
          const checked = selected.includes(option.id)

          return (
            <label
              key={option.id}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-deep-teal has-disabled:cursor-not-allowed has-disabled:opacity-70 ${
                checked ? 'border-deep-teal bg-mist' : 'border-[#e7e1d3] bg-white hover:border-deep-teal'
              }`}
            >
              <input
                type={single ? 'radio' : 'checkbox'}
                name="poll-option"
                value={option.id}
                checked={checked}
                onChange={() => onToggle(option.id)}
                className="h-4 w-4 shrink-0 accent-deep-teal"
              />
              <span className="min-w-0 wrap-break-word text-[15px] font-medium text-text-main">{option.text}</span>
            </label>
          )
        })}
      </div>

      {interactive && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSubmit}
            disabled={selected.length === 0 || submitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-7 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Vote size={16} aria-hidden="true" />}
            {submitting ? 'Voting...' : 'Vote'}
            {locked && (
              <>
                <Lock size={14} aria-hidden="true" />
                <span className="sr-only">(locked)</span>
              </>
            )}
          </button>

          <p className="text-xs text-text-muted">
            {selected.length === 0
              ? 'Choose an option to vote.'
              : locked
                ? 'You will be asked to sign in with a university email first.'
                : 'Your vote is anonymous and cannot be changed.'}
          </p>
        </div>
      )}
    </fieldset>
  )
}