import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Every open dialog or drawer registers here. Only the one on top reacts to Tab and Escape,
// so a report dialog opened from the detail drawer closes by itself, not together with the drawer.
const openDialogs = []
let scrollLocks = 0

// Keeps keyboard focus inside a dialog or drawer, closes on Escape,
// locks page scrolling, and puts focus back where it was when it closes.
export function useFocusTrap(containerRef, active, onEscape) {
  const escapeRef = useRef(onEscape)

  useEffect(() => {
    escapeRef.current = onEscape
  })

  useEffect(() => {
    if (!active) return undefined

    const container = containerRef.current
    if (!container) return undefined

    const token = {}
    openDialogs.push(token)

    const previouslyFocused = document.activeElement
    const first = container.querySelector('[data-autofocus]') || container.querySelector(FOCUSABLE)
    if (first) first.focus()

    const onKeyDown = (event) => {
      if (openDialogs[openDialogs.length - 1] !== token) return

      if (event.key === 'Escape') {
        event.stopPropagation()
        if (escapeRef.current) escapeRef.current()
        return
      }

      if (event.key !== 'Tab') return

      const nodes = Array.from(container.querySelectorAll(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null
      )
      if (nodes.length === 0) return

      const firstNode = nodes[0]
      const lastNode = nodes[nodes.length - 1]

      if (event.shiftKey && document.activeElement === firstNode) {
        event.preventDefault()
        lastNode.focus()
      } else if (!event.shiftKey && document.activeElement === lastNode) {
        event.preventDefault()
        firstNode.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    scrollLocks += 1
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', onKeyDown)

      const index = openDialogs.indexOf(token)
      if (index !== -1) openDialogs.splice(index, 1)

      scrollLocks = Math.max(0, scrollLocks - 1)
      if (scrollLocks === 0) document.body.style.overflow = ''

      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus()
      }
    }
  }, [containerRef, active])
}