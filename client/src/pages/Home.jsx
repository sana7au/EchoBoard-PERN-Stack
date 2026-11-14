import { Link } from 'react-router-dom'
import { Flag, Lock, Plus, ThumbsUp, Vote } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { gateStatus } from '../lib/gates.js'

// Temporary demo of the gate. The real buttons arrive in H12 (me too, report), H16 (vote), H17 (create poll).
const DEMO_ACTIONS = [
  { key: 'me_too', label: 'Me too', icon: ThumbsUp, done: 'Me too counted (demo).' },
  { key: 'report_post', label: 'Report', icon: Flag, done: 'Report sent (demo).' },
  { key: 'vote_poll', label: 'Vote', icon: Vote, done: 'Vote counted (demo).' },
  { key: 'create_poll', label: 'Create poll', icon: Plus, done: 'Create poll form opened (demo).' }
]

export default function Home() {
  const { user, requireAction } = useAuth()
  const toast = useToast()

  return (
    <main className="lp-page-in flex min-h-[calc(100vh-4rem)] items-center justify-center px-5 py-10">
      <div className="lp-card w-full max-w-xl p-8 text-center">
        <h1 className="font-heading text-4xl font-bold text-ink-teal">
          Echo<span className="text-deep-teal">Board</span> Home
        </h1>
        <p className="mt-3 text-text-muted">
          The campus overview is built in a later hour. Use the buttons below to try the gate.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {DEMO_ACTIONS.map((action) => {
            const Icon = action.icon
            const locked = gateStatus(user, action.key) !== 'ok'

            return (
              <button
                key={action.key}
                type="button"
                onClick={() => requireAction(action.key, () => toast(action.done, 'success'))}
                className="inline-flex items-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 py-2.5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
              >
                <Icon size={16} aria-hidden="true" />
                {action.label}
                {locked && (
                  <>
                    <Lock size={14} aria-hidden="true" />
                    <span className="sr-only">(locked)</span>
                  </>
                )}
              </button>
            )
          })}
        </div>

        <Link
          to="/"
          className="mt-8 inline-block text-sm font-semibold text-deep-teal underline underline-offset-4"
        >
          Back to the opening page
        </Link>
      </div>
    </main>
  )
}