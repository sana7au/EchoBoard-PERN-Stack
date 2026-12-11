import { Link, Outlet } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'

const primary =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'
const secondary =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist'

function Shell({ children }) {
  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-10">
      <div className="lp-card mx-auto flex max-w-lg flex-col items-center p-8 text-center">{children}</div>
    </main>
  )
}

export default function RequireRole({ roles }) {
  const { user, loading, openGate } = useAuth()

  if (loading) {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8">
        <div role="status" className="lp-card p-8 text-center text-sm text-text-muted">
          Checking your session...
        </div>
      </main>
    )
  }

  if (!user) {
    return (
      <Shell>
        <Lock size={32} aria-hidden="true" className="text-deep-teal" />
        <h1 className="mt-3 font-heading text-2xl font-bold text-ink-teal">Sign in to continue</h1>
        <p className="mt-1 text-sm text-text-muted">This page is only available after you sign in.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => openGate({ mode: 'login' })} className={primary}>Log in</button>
          <button type="button" onClick={() => openGate({ mode: 'join' })} className={secondary}>Join</button>
        </div>
      </Shell>
    )
  }

  if (roles && !roles.includes(user.role)) {
    const forStudents = roles.includes('student')

    return (
      <Shell>
        <Lock size={32} aria-hidden="true" className="text-deep-teal" />
        <h1 className="mt-3 font-heading text-2xl font-bold text-ink-teal">
          {forStudents ? 'Students only' : 'Not available for your role'}
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          {forStudents ? 'This page is for verified student accounts.' : 'You do not have access to this page.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {user.role === 'guest' && forStudents && (
            <button
              type="button"
              onClick={() =>
                openGate({ mode: 'join', notice: 'Use your university email (it must end in .edu) to get a student account.' })
              }
              className={primary}
            >
              Verify a university email
            </button>
          )}
          <Link to="/home" className={secondary}>Back to Home</Link>
        </div>
      </Shell>
    )
  }

  return <Outlet />
}