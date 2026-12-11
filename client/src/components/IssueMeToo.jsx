import { useState } from 'react'
import { Lock, ThumbsUp } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { gateStatus } from '../lib/gates.js'

const base =
  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

const idle = 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'

/**
 * The Me too button of an issue, used on the cards and on the details page.
 * Locked for visitors and guests (the gate modal opens), pressed once you said it.
 * The server enforces every rule again. The button is only a convenience.
 */
export default function IssueMeToo({ issue, onMeToo }) {
  const { user } = useAuth()
  const [popped, setPopped] = useState(false)

  const locked = gateStatus(user, 'me_too') !== 'ok'
  const supported = Boolean(issue.supported)

  const handleClick = () => {
    // The small pop only plays for a real, new me-too
    if (!locked && !supported) setPopped(true)
    onMeToo(issue)
  }

  const label = `Me too, ${issue.supporters} so far${supported ? ', you said me too' : ''}${locked ? ' (locked)' : ''}`

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={supported}
      aria-label={label}
      className={`${base} ${supported ? 'border-deep-teal bg-deep-teal text-white' : idle}`}
    >
      <ThumbsUp size={15} aria-hidden="true" className={popped ? 'feed-pop' : ''} />
      Me too
      <span className={`font-semibold ${supported ? 'text-white' : 'text-deep-teal'}`}>{issue.supporters}</span>
      {locked && <Lock size={13} aria-hidden="true" />}
    </button>
  )
}