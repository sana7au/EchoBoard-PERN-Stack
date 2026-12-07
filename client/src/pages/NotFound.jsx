import { Link, useLocation } from 'react-router-dom'
import { Compass, ListChecks, Map as MapIcon, MessageSquareText, Vote } from 'lucide-react'

// The 404 page. It sits inside the normal layout, so the navigation bar is still there.
const LINKS = [
  { to: '/feedback', label: 'Feedback', icon: MessageSquareText },
  { to: '/polls', label: 'Polls', icon: Vote },
  { to: '/map', label: 'Campus map', icon: MapIcon },
  { to: '/issues', label: 'Issues', icon: ListChecks }
]

export default function NotFound() {
  const { pathname } = useLocation()

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-10 sm:py-16">
      <div className="lp-card mx-auto flex max-w-xl flex-col items-center p-8 text-center sm:p-10">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-mist text-deep-teal">
          <Compass size={28} aria-hidden="true" />
        </span>

        <p className="mt-4 font-heading text-6xl font-bold text-deep-teal">404</p>
        <h1 className="mt-2 font-heading text-2xl font-bold text-ink-teal">Page not found</h1>
        <p className="mt-2 text-sm text-text-muted">
          There is no page at <code className="break-all rounded bg-mist px-1.5 py-0.5 text-ink-teal">{pathname}</code>.
          The link may be old or mistyped.
        </p>

        <Link
          to="/home"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
        >
          Go to Home
        </Link>

        <p className="mt-6 text-sm text-text-muted">Or jump straight to:</p>

        <ul className="mt-3 flex flex-wrap justify-center gap-2">
          {LINKS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link
                to={to}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e1d3] bg-white px-3.5 py-1.5 text-sm font-medium text-text-main transition hover:border-deep-teal hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}