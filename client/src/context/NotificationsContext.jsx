import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from './AuthContext.jsx'

// The unread number of the bell. It is fetched when someone signs in, again every 30 seconds while the tab is
// visible, and again when the person comes back to the tab. The request also lets the server create any
// notifications the person has not got yet (see server/src/utils/notify.js).
const REFRESH_MS = 30 * 1000

const NotificationsContext = createContext(null)

export function NotificationsProvider({ children }) {
  const { user } = useAuth()

  // Guests and visitors have nothing to follow, so nothing is asked for them
  const userId = user && user.role === 'student' ? user.id : ''

  // The count is stamped with the person it belongs to, so a new person never sees the old person's number
  const [count, setCount] = useState({ userId: '', unread: 0 })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!userId) return undefined

    const controller = new AbortController()

    const load = () => {
      // silent: a stale token here must not open the login window by itself
      api('/notifications/unread-count', { silent: true, signal: controller.signal })
        .then((data) => setCount({ userId, unread: data.unreadCount }))
        .catch(() => {
          // the next refresh tries again
        })
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }

    load()
    const timer = setInterval(onVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, tick])

  const unreadCount = count.userId === userId ? count.unread : 0

  // The list page sets the number it just learned, so the bell changes at once
  const setUnreadCount = useCallback((unread) => setCount({ userId, unread }), [userId])

  // Asks the server again right now
  const refresh = useCallback(() => setTick((current) => current + 1), [])

  const value = useMemo(() => ({ unreadCount, setUnreadCount, refresh }), [unreadCount, setUnreadCount, refresh])

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
}

export function useNotifications() {
  const context = useContext(NotificationsContext)

  if (!context) {
    throw new Error('useNotifications must be used inside NotificationsProvider')
  }

  return context
}