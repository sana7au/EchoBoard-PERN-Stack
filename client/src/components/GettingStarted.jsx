import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  Eye,
  ListChecks,
  Map as MapIcon,
  MessageSquareText,
  ShieldCheck,
  ThumbsUp,
  Vote,
  X
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { guideSeen, markGuideSeen } from '../lib/gettingStarted.js'

// First-time guidance: a short "how to use EchoBoard" card at the top of Home, written for the person's role.
// It shows once per account in this browser. "Got it" closes it for good, and the Account page can bring it back.

const STEPS = {
  guest: [
    { icon: Eye, title: 'You can look around', text: 'Browse feedback, polls, the map and issues in view-only mode.', to: '/feedback' },
    { icon: MapIcon, title: 'See the campus map', text: 'Each building shows how many issues it has and how serious they are.', to: '/map' },
    { icon: ListChecks, title: 'Follow the issues', text: 'Similar complaints are grouped into one issue with a public timeline.', to: '/issues' }
  ],
  student: [
    { icon: MessageSquareText, title: 'Speak up', text: 'Post feedback in three steps. Your name is never stored with it.', to: '/feedback/new' },
    { icon: ThumbsUp, title: 'Back others', text: 'Press me too on feedback or issues you agree with.', to: '/feedback' },
    { icon: Vote, title: 'Vote in polls', text: 'One vote each, and nobody can see who voted for what.', to: '/polls' },
    { icon: ListChecks, title: 'Watch it get fixed', text: 'You get a notification when an issue you back changes status.', to: '/issues' }
  ],
  staff: [
    { icon: ShieldCheck, title: 'Moderate', text: 'Review held and reported posts. Every action goes in the audit log.', to: '/staff/moderation' },
    { icon: Vote, title: 'Run polls', text: 'Create polls, close them early and manage them in one place.', to: '/staff/polls' },
    { icon: BarChart3, title: 'Read the analytics', text: 'The heatmap, trends and exports show where students are unhappy.', to: '/staff/analytics' }
  ]
}

function stepsFor(role) {
  if (role === 'guest') return STEPS.guest
  if (role === 'moderator' || role === 'admin') return STEPS.staff
  return STEPS.student
}

export default function GettingStarted() {
  const { user, openGate } = useAuth()
  const [closedFor, setClosedFor] = useState('')

  if (!user || closedFor === user.id || guideSeen(user.id)) return null

  const steps = stepsFor(user.role)

  const close = () => {
    markGuideSeen(user.id)
    setClosedFor(user.id)
  }

  return (
    <section aria-label="Getting started" className="lp-card relative mt-6 border-2 border-bright-teal/50 bg-mist/60 p-5 sm:p-6">
      <button
        type="button"
        onClick={close}
        aria-label="Close the getting started guide"
        className="absolute right-3 top-3 rounded-full p-2 text-text-muted transition hover:bg-white focus-visible:outline-2 focus-visible:outline-deep-teal"
      >
        <X size={18} aria-hidden="true" />
      </button>

      <h2 className="pr-10 font-heading text-xl font-bold text-ink-teal">New here? Here is how EchoBoard works</h2>
      <p className="mt-1 text-sm text-text-muted">
        {user.role === 'guest'
          ? 'You are in view-only mode. Verify a university email to take part.'
          : 'Feedback becomes a shared issue, the university acts, and the fix is made visible.'}
      </p>

      <ul className={`mt-4 grid gap-3 sm:grid-cols-2 ${steps.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
        {steps.map(({ icon: Icon, title, text, to }, index) => (
          <li key={title}>
            <Link
              to={to}
              className="flex h-full flex-col gap-1.5 rounded-xl border border-[#e7e1d3] bg-white p-4 transition hover:border-deep-teal focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <span className="flex items-center gap-2 text-sm font-bold text-ink-teal">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-deep-teal text-xs text-white">
                  {index + 1}
                </span>
                <Icon size={16} aria-hidden="true" className="text-deep-teal" />
                {title}
              </span>
              <span className="text-sm text-text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={close}
          className="inline-flex h-10 items-center justify-center rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
        >
          Got it
        </button>

        {user.role === 'guest' && (
          <button
            type="button"
            onClick={() =>
              openGate({ mode: 'join', notice: 'Use your university email (it must end in .edu) to get a student account.' })
            }
            className="inline-flex h-10 items-center justify-center rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
          >
            Verify a university email
          </button>
        )}
      </div>
    </section>
  )
}