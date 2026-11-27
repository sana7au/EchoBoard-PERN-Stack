import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../lib/useMediaQuery.js'

const DURATION_MS = 900

// A number that counts up from 0 the first time it enters the screen (plan Section 5.3).
// With the reduced-motion setting the final number just appears. Screen readers get the final number at once.
export default function CountUp({ value, className = '' }) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const animate = !reduced && typeof IntersectionObserver !== 'undefined'

  const ref = useRef(null)
  const from = useRef(0)
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (!animate) return undefined

    const element = ref.current
    let frame = 0

    const run = () => {
      const start = performance.now()
      const begin = from.current

      const step = (time) => {
        const progress = Math.min(1, (time - start) / DURATION_MS)
        const eased = 1 - (1 - progress) ** 3
        const current = Math.round(begin + (value - begin) * eased)

        from.current = current
        setDisplay(current)

        if (progress < 1) frame = requestAnimationFrame(step)
      }

      frame = requestAnimationFrame(step)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          run()
        }
      },
      { threshold: 0.4 }
    )

    observer.observe(element)

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [animate, value])

  return (
    <>
      <span ref={ref} aria-hidden="true" className={`tabular-nums ${className}`}>
        {(animate ? display : value).toLocaleString()}
      </span>
      <span className="sr-only">{value.toLocaleString()}</span>
    </>
  )
}