import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, tokenStore } from '../lib/api.js'
import { GATED_ACTIONS, deniedMessage, gateStatus } from '../lib/gates.js'
import { useToast } from '../components/Toast.jsx'

const AuthContext = createContext(null)

const CLOSED_GATE = {
  open: false,
  session: 0,
  mode: 'join',
  view: 'form',
  notice: '',
  actionLabel: ''
}

export function AuthProvider({ children }) {
  const toast = useToast()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()))
  const [gate, setGate] = useState(CLOSED_GATE)

  // Pending action memory: the action the person tried before the gate opened
  const pendingRef = useRef(null)
  const sessionCounter = useRef(0)

  // Restore the session after a page reload
  useEffect(() => {
    if (!tokenStore.get()) return undefined

    let cancelled = false

    api('/auth/me', { silent: true })
      .then((data) => {
        if (!cancelled) setUser(data.user)
      })
      .catch((error) => {
        if (error.status === 401) tokenStore.clear()
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const openGate = useCallback((options = {}) => {
    sessionCounter.current += 1
    setGate({
      open: true,
      session: sessionCounter.current,
      mode: options.mode || 'join',
      view: options.view || 'form',
      notice: options.notice || '',
      actionLabel: options.actionLabel || ''
    })
  }, [])

  // Closing the gate forgets the pending action
  const closeGate = useCallback(() => {
    pendingRef.current = null
    setGate((current) => ({ ...current, open: false }))
  }, [])

  // Expired token mid-use: the modal reopens on the login step only
  useEffect(() => {
    const onExpired = () => {
      tokenStore.clear()
      setUser(null)
      openGate({ mode: 'login', notice: 'Your session expired. Please log in again.' })
    }

    window.addEventListener('echoboard:session-expired', onExpired)
    return () => window.removeEventListener('echoboard:session-expired', onExpired)
  }, [openGate])

  /**
   * The one entry point for every locked action.
   * Runs the action if allowed, otherwise opens the gate (and remembers the action)
   * or shows a toast when the role is simply too low.
   */
  const requireAction = useCallback(
    (actionKey, run) => {
      if (loading) {
        toast('Checking your session. Try again in a moment.', 'info')
        return false
      }

      const status = gateStatus(user, actionKey)
      const rule = GATED_ACTIONS[actionKey]

      if (status === 'ok') {
        run()
        return true
      }

      if (status === 'forbidden') {
        toast(deniedMessage(actionKey), 'error')
        return false
      }

      pendingRef.current = { key: actionKey, run }

      openGate({
        mode: rule.minRole === 'student' ? 'join' : 'login',
        view: status === 'guest' ? 'guest' : 'form',
        actionLabel: rule.label,
        notice: status === 'login' ? `Sign in to continue: ${rule.label.toLowerCase()}.` : ''
      })

      return false
    },
    [loading, user, toast, openGate]
  )

  /**
   * Called by the gate modal after a successful login or OTP.
   * Returns 'resumed' (pending action replayed), 'locked' (account still cannot do it)
   * or 'done' (nothing was pending).
   */
  const completeAuth = useCallback(
    (token, nextUser) => {
      tokenStore.set(token)
      setUser(nextUser)

      const pending = pendingRef.current

      if (pending && gateStatus(nextUser, pending.key) !== 'ok') {
        return 'locked'
      }

      pendingRef.current = null
      setGate((current) => ({ ...current, open: false }))

      if (pending) {
        toast('You are signed in. Continuing where you left off.', 'success')
        setTimeout(pending.run, 0)
        return 'resumed'
      }

      if (nextUser.role === 'guest') {
        toast('You are signed in with a guest account (view only).', 'info')
      } else {
        toast('You are signed in.', 'success')
      }

      return 'done'
    },
    [toast]
  )

  const signOut = useCallback(() => {
    tokenStore.clear()
    pendingRef.current = null
    setUser(null)
    toast('You have been logged out.', 'info')
  }, [toast])

  const value = useMemo(
    () => ({
      user,
      loading,
      role: user ? user.role : null,
      gate,
      openGate,
      closeGate,
      requireAction,
      completeAuth,
      signOut
    }),
    [user, loading, gate, openGate, closeGate, requireAction, completeAuth, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return context
}