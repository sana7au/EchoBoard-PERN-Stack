import { Link, Outlet, useLocation } from 'react-router-dom'
import { Lock, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { ROLE_LABELS, gateStatus } from '../lib/gates.js'
import { STAFF_MENU } from '../lib/menu.js'

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

function LockedCard({ title, text, children }) {
  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="lp-card mx-auto flex max-w-xl flex-col items-center p-8 text-center">
        <Lock size={32} aria-hidden="true" className="text-deep-teal" />
        <h1 className="mt-3 font-heading text-xl font-bold text-ink-teal">{title}</h1>
        <p className="mt-1 max-w-md text-sm text-text-muted">{text}</p>
        {children}
      </div>
    </main>
  )
}

// The layout of every Staff Console page: access check, a small sub-navigation and the page itself.
export default function StaffLayout() {
  const { user, loading, requireAction } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8">
        <div role="status" className="lp-card p-8 text-center text-sm text-text-muted">
          Checking your session...
        </div>
      </main>
    )
  }

  const isStaff = Boolean(user) && (user.role === 'moderator' || user.role === 'admin')

  if (!isStaff) {
    return (
      <LockedCard
        title={user ? 'Moderators and admins only' : 'Sign in to open the Staff Console'}
        text={
          user
            ? 'The Staff Console is only for moderators and admins.'
            : 'The Staff Console needs a moderator or admin account.'
        }
      >
        {user ? (
          <Link to="/home" className={`${secondaryButton} mt-5`}>
            Back to Home
          </Link>
        ) : (
          <button type="button" onClick={() => requireAction('staff_moderation', () => {})} className={`${primaryButton} mt-5`}>
            <Lock size={15} aria-hidden="true" />
            Sign in
          </button>
        )}
      </LockedCard>
    )
  }

  const visibleItems = STAFF_MENU.items.filter((item) => gateStatus(user, item.gate) === 'ok')

  // A page this role cannot use (for example an admin page opened by a moderator)
  const currentItem = STAFF_MENU.items.find((item) => item.path === location.pathname)
  const blocked = Boolean(currentItem) && gateStatus(user, currentItem.gate) !== 'ok'

  return (
    <>
      <div className="border-b border-[#e7e1d3] bg-white print:hidden">
        <div className="mx-auto max-w-300 px-5 pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-deep-teal">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="font-heading text-lg font-bold leading-tight text-ink-teal">Staff Console</p>
              <p className="text-xs text-text-muted">Signed in as {ROLE_LABELS[user.role]}</p>
            </div>
          </div>

          <nav aria-label="Staff pages" className="mt-4 flex gap-1 overflow-x-auto">
            {visibleItems.map((item) => {
              const Icon = item.icon
              const active = location.pathname === item.path

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={active ? 'page' : undefined}
                  className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-deep-teal ${
                    active
                      ? 'border-deep-teal text-deep-teal'
                      : 'border-transparent text-text-muted hover:border-[#d8d2c3] hover:text-ink-teal'
                  }`}
                >
                  <Icon size={16} aria-hidden="true" />
                  {item.title}
                </Link>
              )
            })}
          </nav>
        </div>
      </div>

      {blocked ? (
        <LockedCard title="Admins only" text="This page is only available to admins.">
          <Link to="/staff/moderation" className={`${secondaryButton} mt-5`}>
            Open the moderation queue
          </Link>
        </LockedCard>
      ) : (
        <Outlet />
      )}
    </>
  )
}