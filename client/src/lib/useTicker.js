import { useEffect, useState } from 'react'

// The current time, refreshed every second. Countdowns read it, so one timer drives a whole page.
export function useTicker(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])

  return now
}