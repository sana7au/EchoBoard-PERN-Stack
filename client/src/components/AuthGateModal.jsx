import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Eye, EyeOff, Info, KeyRound, Lock, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, api } from '../lib/api.js'
import { checkPassword } from '../lib/password.js'
import { useFocusTrap } from '../lib/useFocusTrap.js'
import GoogleSignInButton from './GoogleSignInButton.jsx'
import PasswordStrength from './PasswordStrength.jsx'

const inputClass =
  'w-full rounded-xl border border-[#e7e1d3] bg-off-white px-4 py-3 text-text-main placeholder:text-text-muted/70 focus:border-deep-teal focus:outline-none focus:ring-2 focus:ring-bright-teal/60'

const primaryButton =
  'w-full rounded-full bg-deep-teal px-6 py-3 text-base font-semibold text-white transition hover:bg-ink-teal disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'w-full rounded-full border-2 border-deep-teal bg-white px-6 py-2.5 text-base font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const linkButton =
  'text-sm font-semibold text-deep-teal underline underline-offset-4 hover:text-ink-teal disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline'

// How long a code stays valid. Keep in step with otp.expiryMinutes in server/src/config/env.js
const OTP_MINUTES = 10

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

// Live hint under the email field: always an icon plus a text label, never color alone
const HINT_STYLES = {
  student: { Icon: BadgeCheck, color: '#009E73' },
  guest: { Icon: Eye, color: '#8C8573' },
  invalid: { Icon: Info, color: '#D55E00' }
}

function HintLine({ hint }) {
  if (!hint) {
    return <p className="mt-2 min-h-6 text-sm" aria-live="polite" />
  }

  const style = HINT_STYLES[hint.status] || HINT_STYLES.invalid
  const Icon = style.Icon

  return (
    <p className="mt-2 flex min-h-6 items-start gap-2 text-sm text-text-main" aria-live="polite">
      <Icon size={16} className="mt-0.5 shrink-0" style={{ color: style.color }} aria-hidden="true" />
      <span>{hint.message}</span>
    </p>
  )
}

export default function AuthGateModal() {
  const { gate } = useAuth()

  if (!gate.open) return null

  // A new key for every opening, so the form always starts fresh
  return <GateDialog key={gate.session} />
}

function GateDialog() {
  const { gate, user, closeGate, completeAuth } = useAuth()
  const dialogRef = useRef(null)

  useFocusTrap(dialogRef, true, closeGate)

  const [mode, setMode] = useState(gate.mode) // 'join' | 'login'
  const [step, setStep] = useState(gate.view === 'guest' ? 'blocked' : 'email') // 'email' | 'otp' | 'blocked'
  const [blockedRole, setBlockedRole] = useState(user ? user.role : 'guest')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [hint, setHint] = useState(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [expiresAt, setExpiresAt] = useState(0) // when the newest code stops working (0 = no code sent yet)
  const [clock, setClock] = useState(() => Date.now())

  // Live email hint: waits 400 ms after typing stops, then asks the server
  useEffect(() => {
    const value = email.trim()
    if (!value) return undefined

    const controller = new AbortController()

    const timer = setTimeout(async () => {
      try {
        const data = await api('/auth/check-email', {
          method: 'POST',
          auth: false,
          body: { email: value },
          signal: controller.signal
        })
        setHint({ for: value, status: data.status, message: data.message })
      } catch (err) {
        if (err.name !== 'AbortError') setHint(null)
      }
    }, 400)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [email])

  // Resend countdown (one tick per second)
  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((current) => current - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  // Code expiry countdown: ticks once a second and stops by itself when the code has expired
useEffect(() => {
  if (expiresAt <= 0) return undefined

  const timer = setInterval(() => {
    const current = Date.now()
    setClock(current)
    if (current >= expiresAt) clearInterval(timer)
  }, 1000)

  return () => clearInterval(timer)
}, [expiresAt])

const secondsToExpire = expiresAt > 0 ? Math.max(0, Math.ceil((expiresAt - clock) / 1000)) : null
const expiryText =
  secondsToExpire === null
    ? `It expires in ${OTP_MINUTES} minutes.`
    : secondsToExpire > 0
      ? `It expires in ${formatClock(secondsToExpire)}.`
      : 'This code has expired. Press Resend code to get a new one.'

  const trimmedEmail = email.trim()
  const currentHint = trimmedEmail && hint && hint.for === trimmedEmail ? hint : null

  // Called every time a code was just sent: starts the resend countdown and the expiry countdown
const startCooldown = (seconds) => {
  setCooldown(Math.max(0, Number(seconds) || 0))
  setClock(Date.now())
  setExpiresAt(Date.now() + OTP_MINUTES * 60 * 1000)
}

  const finish = (token, nextUser) => {
    const outcome = completeAuth(token, nextUser)

    if (outcome === 'locked') {
      setBlockedRole(nextUser.role)
      setStep('blocked')
    }
  }

  const switchToJoin = () => {
    setMode('join')
    setEmail('')
    setPassword('')
    setCode('')
    setError('')
    setInfo('')
    setStep('email')
  }

  const toggleMode = () => {
    setMode((current) => (current === 'join' ? 'login' : 'join'))
    setError('')
    setInfo('')
    setShowPassword(false)
  }

  // The account exists but the email was never verified: send a fresh code and go to the OTP step
  const goToVerification = async (cleanEmail) => {
    try {
      const data = await api('/auth/resend-otp', {
        method: 'POST',
        auth: false,
        body: { email: cleanEmail }
      })
      startCooldown(data.resendAfterSeconds)
      setInfo('Your email is not verified yet. We sent you a new code.')
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OTP_COOLDOWN') {
        startCooldown(err.details.retryAfterSeconds)
        setInfo('A code was sent a moment ago. Enter it below.')
      } else {
        setError(err.message || 'Something went wrong. Please try again.')
        return
      }
    }

    setCode('')
    setStep('otp')
  }

  const submitEmail = async (event) => {
    event.preventDefault()
    if (busy) return

    setError('')
    setInfo('')

    const cleanEmail = email.trim().toLowerCase()

    if (!cleanEmail || !password) {
      setError('Enter your email and password.')
      return
    }

    // Same rules as the server: the checklist under the field shows what is still missing
    if (mode === 'join') {
      const strength = checkPassword(password, cleanEmail)

      if (!strength.ok) {
        setError(`Choose a stronger password. ${strength.problems[0]}`)
        return
      }
    }

    setBusy(true)

    try {
      if (mode === 'join') {
        const data = await api('/auth/register', {
          method: 'POST',
          auth: false,
          body: { email: cleanEmail, password }
        })

        setEmail(cleanEmail)
        setCode('')
        startCooldown(data.resendAfterSeconds)
        setInfo(`We sent a 6-digit code to ${data.email}.`)
        setStep('otp')
      } else {
        const data = await api('/auth/login', {
          method: 'POST',
          auth: false,
          body: { email: cleanEmail, password }
        })

        finish(data.token, data.user)
      }
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setError('Something went wrong. Please try again.')
      } else if (err.code === 'EMAIL_EXISTS') {
        setMode('login')
        setError('An account with this email already exists. Log in with your password.')
      } else if (err.code === 'OTP_COOLDOWN') {
        setEmail(cleanEmail)
        startCooldown(err.details.retryAfterSeconds)
        setInfo('A code was sent a moment ago. Enter it below.')
        setCode('')
        setStep('otp')
      } else if (err.code === 'NOT_VERIFIED') {
        setEmail(cleanEmail)
        await goToVerification(cleanEmail)
      } else {
        setError(err.message)
      }
    } finally {
      setBusy(false)
    }
  }

  const submitCode = async (event) => {
    event.preventDefault()
    if (busy) return

    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code.')
      return
    }

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/verify-otp', {
        method: 'POST',
        auth: false,
        body: { email: email.trim().toLowerCase(), code }
      })

      // Registering by email does not sign the person in. The email is verified, now they log in with their password.
      setMode('login')
      setStep('email')
      setPassword('')
      setShowPassword(false)
      setCode('')
      setInfo(data.message || 'Your email is verified. Log in with your password to continue.')
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setError('Something went wrong. Please try again.')
      } else if (err.code === 'ALREADY_VERIFIED') {
        setStep('email')
        setMode('login')
        setError(err.message)
      } else {
        // Wrong code (with attempts left), too many attempts, or expired code
        setCode('')
        setError(err.message)
      }
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (busy || cooldown > 0) return

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/resend-otp', {
        method: 'POST',
        auth: false,
        body: { email: email.trim().toLowerCase() }
      })

      startCooldown(data.resendAfterSeconds)
      setCode('')
      setInfo('A new code has been sent.')
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OTP_COOLDOWN') {
        startCooldown(err.details.retryAfterSeconds)
      }
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

    // ------------------------------------------------------------------
  // Forgot password: email, then the 6-digit code with a new password, then back to the login
  // ------------------------------------------------------------------
  const goToForgot = () => {
    setStep('forgot')
    setPassword('')
    setShowPassword(false)
    setCode('')
    setError('')
    setInfo('')
  }

  const backToLogin = () => {
    setMode('login')
    setStep('email')
    setPassword('')
    setShowPassword(false)
    setCode('')
    setError('')
    setInfo('')
  }

  const submitForgot = async (event) => {
    event.preventDefault()
    if (busy) return

    const cleanEmail = email.trim().toLowerCase()

    if (!cleanEmail) {
      setError('Enter your email address.')
      return
    }

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email: cleanEmail }
      })

      // The answer is the same for every email, so the page never says whether an account exists
      setEmail(cleanEmail)
      setCode('')
      setPassword('')
      setShowPassword(false)
      startCooldown(data.resendAfterSeconds)
      setInfo(data.message)
      setStep('reset')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const resendReset = async () => {
    if (busy || cooldown > 0) return

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email: email.trim().toLowerCase() }
      })

      startCooldown(data.resendAfterSeconds)
      setCode('')
      setInfo('If this email has an account, we sent a new code.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const submitReset = async (event) => {
    event.preventDefault()
    if (busy) return

    const cleanEmail = email.trim().toLowerCase()

    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code.')
      return
    }

    // Same rules as the server: the checklist under the field shows what is still missing
    const strength = checkPassword(password, cleanEmail)

    if (!strength.ok) {
      setError(`Choose a stronger password. ${strength.problems[0]}`)
      return
    }

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { email: cleanEmail, code, password }
      })

      // The reset does not sign the person in. They log in with the new password.
      setMode('login')
      setStep('email')
      setPassword('')
      setShowPassword(false)
      setCode('')
      setInfo(data.message || 'Your password was updated. Log in with your new password.')
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setError('Something went wrong. Please try again.')
      } else {
        if (err.code === 'INVALID_CODE') setCode('')
        setError(err.message)
      }
    } finally {
      setBusy(false)
    }
  }

  // Sign in with Google: Google proved the mailbox, so there is no code and no second login.
  // The server checks the Google token and the person is signed in at once (a pending action carries on).
  const handleGoogle = async (credential) => {
    if (busy) return

    setBusy(true)
    setError('')
    setInfo('')

    try {
      const data = await api('/auth/google', {
        method: 'POST',
        auth: false,
        body: { credential }
      })

      finish(data.token, data.user)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  // ------------------------------------------------------------------
  // Titles
  // ------------------------------------------------------------------
  let title = mode === 'join' ? 'Join EchoBoard' : 'Welcome back'
  let TitleIcon = Lock

    if (step === 'otp') {
    title = 'Check your email'
    TitleIcon = KeyRound
  } else if (step === 'forgot') {
    title = 'Reset your password'
    TitleIcon = KeyRound
  } else if (step === 'reset') {
    title = 'Choose a new password'
    TitleIcon = KeyRound
  } else if (step === 'blocked') {
    title = blockedRole === 'guest' ? 'View-only mode' : 'Not available for your role'
    TitleIcon = Eye
  }

  const actionText = gate.actionLabel ? `"${gate.actionLabel}"` : 'this action'

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center p-4 sm:items-center">
      <div
        className="ui-fade absolute inset-0 bg-ink-teal/50 backdrop-blur-sm"
        onClick={closeGate}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gate-title"
        className="ui-slide-up relative max-h-[92svh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#e7e1d3] bg-white p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={closeGate}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-full p-2 text-text-muted transition hover:bg-mist"
        >
          <X size={20} aria-hidden="true" />
        </button>

        <div className="flex items-center gap-3 pr-8">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist text-deep-teal">
            <TitleIcon size={22} aria-hidden="true" />
          </span>
          <h2 id="gate-title" className="font-heading text-2xl font-bold text-ink-teal">
            {title}
          </h2>
        </div>

        {/* ---------------- Step: email and password ---------------- */}
        {step === 'email' && (
          <form onSubmit={submitEmail} noValidate className="mt-4 space-y-4">
            <p className="text-sm text-text-muted">
              {gate.notice ||
                (mode === 'join'
                  ? 'Use your university email to post, vote and follow issues. Any other email gets a view-only guest account.'
                  : 'Log in to continue.')}
            </p>

            <div>
              <label htmlFor="gate-email" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                Email
              </label>
              <input
                id="gate-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@students.university.edu"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setError('')
                }}
                className={inputClass}
                {...(email ? {} : { 'data-autofocus': true, autoFocus: true })}
              />
              <HintLine hint={currentHint} />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <label htmlFor="gate-password" className="block text-sm font-semibold text-ink-teal">
                  Password
                </label>
                {mode === 'login' && (
                  <button type="button" onClick={goToForgot} className={linkButton}>
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="gate-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'join' ? 'new-password' : 'current-password'}
                  placeholder={mode === 'join' ? 'Create a strong password' : 'Your password'}
                  value={password}
                  maxLength={128}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setError('')
                  }}
                  aria-describedby={mode === 'join' ? 'gate-password-rules' : undefined}
                  className={`${inputClass} pr-12`}
                  {...(email ? { 'data-autofocus': true, autoFocus: true } : {})}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>

              {mode === 'join' && <PasswordStrength id="gate-password-rules" password={password} email={trimmedEmail} />}
            </div>

            {info && (
              <p role="status" className="flex items-start gap-2 text-sm text-text-main">
                <BadgeCheck size={16} className="mt-0.5 shrink-0" style={{ color: '#009E73' }} aria-hidden="true" />
                <span>{info}</span>
              </p>
            )}

            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#D55E00]" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? 'Please wait...' : mode === 'join' ? 'Send my code' : 'Log in'}
            </button>

            <GoogleSignInButton text={mode === 'join' ? 'signup_with' : 'signin_with'} onCredential={handleGoogle} disabled={busy} />

            <p className="text-center text-sm text-text-muted">
              {mode === 'join' ? 'Already have an account? ' : 'New here? '}
              <button type="button" onClick={toggleMode} className={linkButton}>
                {mode === 'join' ? 'Log in' : 'Create an account'}
              </button>
            </p>

            {mode === 'join' && (
              <p className="rounded-xl bg-vanilla px-3 py-2 text-xs leading-relaxed text-text-main">
                Privacy: your university account is used for verification, but your identity is
                not shown with your post. With Google, only your email address is used.
              </p>
            )}
          </form>
        )}

        {/* ---------------- Step: forgot password (ask for the code) ---------------- */}
        {step === 'forgot' && (
          <form onSubmit={submitForgot} noValidate className="mt-4 space-y-4">
            <p className="text-sm text-text-muted">
              Enter the email of your account. We will send a 6-digit code to it.
            </p>

            <div>
              <label htmlFor="gate-forgot-email" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                Email
              </label>
              <input
                id="gate-forgot-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@students.university.edu"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setError('')
                }}
                className={inputClass}
                data-autofocus
                autoFocus
              />
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#D55E00]" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? 'Please wait...' : 'Send reset code'}
            </button>

            <p className="text-center text-sm text-text-muted">
              <button type="button" onClick={backToLogin} className={linkButton}>
                Back to log in
              </button>
            </p>
          </form>
        )}

        {/* ---------------- Step: reset password (code and new password) ---------------- */}
        {step === 'reset' && (
          <form onSubmit={submitReset} noValidate className="mt-4 space-y-4">
            <p className="text-sm text-text-muted">
              If <strong className="text-ink-teal">{email}</strong> has an account, a 6-digit code is on its way.{' '}
              {expiryText}
            </p>

            <div>
              <label htmlFor="gate-reset-code" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                6-digit code
              </label>
              <input
                id="gate-reset-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setError('')
                }}
                className={`${inputClass} text-center text-2xl font-semibold tracking-[0.5em]`}
                data-autofocus
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="gate-reset-password" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                New password
              </label>
              <div className="relative">
                <input
                  id="gate-reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  value={password}
                  maxLength={128}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setError('')
                  }}
                  aria-describedby="gate-reset-rules"
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>

              <PasswordStrength id="gate-reset-rules" password={password} email={trimmedEmail} />
            </div>

            {info && (
              <p role="status" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#0072B2]" aria-hidden="true" />
                <span>{info}</span>
              </p>
            )}

            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#D55E00]" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? 'Updating...' : 'Update password'}
            </button>

            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={resendReset} disabled={busy || cooldown > 0} className={linkButton}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </button>
              <button type="button" onClick={goToForgot} className={linkButton}>
                Use a different email
              </button>
            </div>

            {import.meta.env.DEV && (
              <p className="rounded-xl bg-mist px-3 py-2 text-xs text-text-muted">
                Development note: with no email service configured, the code is printed in the
                server terminal.
              </p>
            )}
          </form>
        )}

        {/* ---------------- Step: OTP ---------------- */}
        {step === 'otp' && (
          <form onSubmit={submitCode} noValidate className="mt-4 space-y-4">
            <p className="text-sm text-text-muted">
              Enter the 6-digit code sent to <strong className="text-ink-teal">{email} </strong>.{' '}
              {expiryText}
            </p>

            <div>
              <label htmlFor="gate-code" className="mb-1.5 block text-sm font-semibold text-ink-teal">
                6-digit code
              </label>
              <input
                id="gate-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setError('')
                }}
                className={`${inputClass} text-center text-2xl font-semibold tracking-[0.5em]`}
                data-autofocus
                autoFocus
              />
            </div>

            {info && (
              <p role="status" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#0072B2]" aria-hidden="true" />
                <span>{info}</span>
              </p>
            )}

            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-text-main">
                <Info size={16} className="mt-0.5 shrink-0 text-[#D55E00]" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? 'Checking...' : 'Verify and continue'}
            </button>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={resend}
                disabled={busy || cooldown > 0}
                className={linkButton}
              >
                {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('email')
                  setError('')
                  setInfo('')
                }}
                className={linkButton}
              >
                Use a different email
              </button>
            </div>

            {import.meta.env.DEV && (
              <p className="rounded-xl bg-mist px-3 py-2 text-xs text-text-muted">
                Development note: with no email service configured, the code is printed in the
                server terminal.
              </p>
            )}
          </form>
        )}

        {/* ---------------- Step: action still locked ---------------- */}
        {step === 'blocked' && (
          <div className="mt-4 space-y-4">
            {blockedRole === 'guest' ? (
              <>
                <p className="text-sm leading-relaxed text-text-muted">
                  Guest accounts can browse everything, but {actionText} needs a student account.
                  The action stays locked until you verify a university email.
                </p>
                <button type="button" onClick={switchToJoin} className={primaryButton}>
                  Verify a university email
                </button>
                <button type="button" onClick={closeGate} className={secondaryButton}>
                  Keep browsing
                </button>
              </>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-text-muted">
                  {actionText} is only available to moderators and admins.
                </p>
                <button type="button" onClick={closeGate} className={secondaryButton}>
                  Close
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}