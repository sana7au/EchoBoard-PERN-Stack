import { useState } from 'react'
import { Check, Flag, Lock, ThumbsUp } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { gateStatus } from '../lib/gates.js'

const base =
  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

const idle = 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'

/**
 * The Me too and Report buttons, used on the cards and in the detail drawer.
 *   Me too   locked for visitors and guests, pressed once you said it, disabled on your own post
 *   Report   locked for visitors and guests, "Reported" once done, hidden on your own post
 * The server enforces every one of these rules again. The buttons are only a convenience.
 */
export default function PostActions({ post, onMeToo, onReport }) {
  const { user } = useAuth()
  const [popped, setPopped] = useState(false)

  const meTooLocked = gateStatus(user, 'me_too') !== 'ok'
  const reportLocked = gateStatus(user, 'report_post') !== 'ok'
  const supported = Boolean(post.supported)

  const handleMeToo = () => {
    // The small pop only plays for a real, new me-too
    if (!meTooLocked && !post.mine && !supported) setPopped(true)
    onMeToo(post)
  }

  const meTooLabel =
    `Me too, ${post.upvotes} so far` +
    (supported ? ', you said me too' : '') +
    (meTooLocked ? ' (locked)' : '')

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleMeToo}
        disabled={post.mine}
        aria-pressed={supported}
        aria-label={meTooLabel}
        title={post.mine ? 'You cannot support your own post' : undefined}
        className={`${base} ${
          supported ? 'border-deep-teal bg-deep-teal text-white' : idle
        } disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-[#e7e1d3] disabled:hover:bg-white`}
      >
        <ThumbsUp size={15} aria-hidden="true" className={popped ? 'feed-pop' : ''} />
        Me too
        <span className={`font-semibold ${supported ? 'text-white' : 'text-deep-teal'}`}>{post.upvotes}</span>
        {meTooLocked && <Lock size={13} aria-hidden="true" />}
      </button>

      {!post.mine &&
        (post.reported ? (
          <span className={`${base} border-[#e7e1d3] bg-off-white text-text-muted`}>
            <Check size={15} aria-hidden="true" />
            Reported
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onReport(post)}
            aria-label={`Report this post${reportLocked ? ' (locked)' : ''}`}
            className={`${base} ${idle}`}
          >
            <Flag size={15} aria-hidden="true" />
            Report
            {reportLocked && <Lock size={13} aria-hidden="true" />}
          </button>
        ))}
    </div>
  )
}