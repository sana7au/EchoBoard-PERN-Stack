import { useCallback, useSyncExternalStore } from 'react'

// true while the screen matches a CSS media query, and it updates when the window is resized.
// Example: useMediaQuery('(min-width: 1024px)')
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query]
  )

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )
}