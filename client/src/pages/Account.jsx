import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CircleAlert, LoaderCircle, Lock, Trash2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { ROLE_LABELS } from '../lib/gates.js'
import { resetGuide } from '../lib/gettingStarted.js'

// Account page: who is signed in, and the delete-account option (plan Section 8).
// The server does the real work in DELETE /api/auth/account. The person has to type their own email to confirm.

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const dangerButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#a84300] px-6 text-sm font-semibold text-white transition hover:bg-[#8a3600] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D55E00] disabled:cursor-not-allowed disabled:opacity-60'

const inputClass =
  'w-full rounded-xl border border-[#e7e1d3] bg-off-white px-4 py-3 text-text-main placeholder:text-text-muted/70 focus:border-deep-teal focus:outline-none focus:ring-2 focus:ring-bright-teal/60'

export default function Account() {
  const navigate = useNavigate()
  const toast = useToast()
  const { user, loading, openGate, signOut } = useAuth()

  const [confirmEmail, setConfirmEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const matches = Boolean(user) && confirmEmail.trim().toLowerCase() === user.email.toLowerCase()

  const deleteAccount = async (event) => {
    event.preventDefault()
    if (busy || !matches) return

    setError('')
    setBusy(true)

    try {
      const data = await api('/auth/account', { method: 'DELETE', body: { confirmEmail: confirmEmail.trim() } })

      // The account is gone, so the saved login goes too
      signOut()
      navigate('/home')
      toast(data.message, 'success')
    } catch (err) {
      setBusy(false)
      setError(err.message || 'Something went wrong. Please try again.')
    }
  }

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <header>
          <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Account</h1>
          <p className="mt-2 text-text-muted">Your sign-in details and the delete-account option.</p>
        </header>

        {loading && (
          <div role="status" className="lp-card mt-6 p-8 text-center text-sm text-text-muted">
            Checking your session...
          </div>
        )}

        {!loading && !user && (
          <div className="lp-card mt-6 flex flex-col items-center p-8 text-center">
            <Lock size={32} aria-hidden="true" className="text-deep-teal" />
            <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">Sign in to see your account</h2>
            <button type="button" onClick={() => openGate({ mode: 'login' })} className={`${primaryButton} mt-5`}>
              <Lock size={15} aria-hidden="true" />
              Sign in
            </button>
          </div>
        )}

        {!loading && user && (
          <div className="mt-6 flex flex-col gap-5">
            <section aria-label="Signed in as" className="lp-card p-5">
              <h2 className="font-heading text-xl font-bold text-ink-teal">Signed in as</h2>
              <p className="mt-2 break-all text-sm font-semibold text-text-main">{user.email}</p>
              <p className="mt-1 text-sm text-text-muted">{ROLE_LABELS[user.role]}</p>
            </section>

            <section aria-label="Getting started guide" className="lp-card p-5">
              <h2 className="font-heading text-xl font-bold text-ink-teal">Getting started guide</h2>
              <p className="mt-1 text-sm text-text-muted">Show the short how-to card on Home again.</p>
              <button
                type="button"
                onClick={() => {
                  resetGuide(user.id)
                  toast('The guide is back on your Home page.', 'success')
                  navigate('/home')
                }}
                className="mt-3 inline-flex h-11 items-center justify-center rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
              >
                Show the guide again
              </button>
            </section>

            <section aria-label="Delete account" className="lp-card border-2 border-[#D55E00]/40 p-5">
              <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-[#a84300]">
                <Trash2 size={20} aria-hidden="true" />
                Delete my account
              </h2>

              <p className="mt-2 text-sm text-text-muted">This cannot be undone.</p>

              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-text-main">
                <li>Your account, your login and your notifications are removed.</li>
                <li>
                  Your posts, me-toos and votes stay on EchoBoard. They were never stored with your name, so nothing
                  links them to you after the deletion.
                </li>
                <li>You can sign up again later, but you will not get your old activity back.</li>
              </ul>

              <form onSubmit={deleteAccount} noValidate className="mt-5 space-y-4">
                <div>
                  <label htmlFor="confirm-email" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                    Type your email to confirm
                  </label>
                  <input
                    id="confirm-email"
                    type="email"
                    autoComplete="off"
                    value={confirmEmail}
                    onChange={(event) => setConfirmEmail(event.target.value)}
                    placeholder={user.email}
                    className={inputClass}
                  />
                </div>

                {error && (
                  <p role="alert" className="flex items-start gap-2 text-sm text-[#a84300]">
                    <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                    {error}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <Link
                    to="/home"
                    className="inline-flex h-11 items-center justify-center rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
                  >
                    Keep my account
                  </Link>
                  <button type="submit" disabled={busy || !matches} className={dangerButton}>
                    {busy ? (
                      <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
                    ) : (
                      <Trash2 size={16} aria-hidden="true" />
                    )}
                    {busy ? 'Deleting...' : 'Delete my account'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}