import { useCallback, useEffect, useRef, useState } from 'react'

const IDLE = { status: 'idle', point: null }

// Turns the browser's error code into one of our states
function statusForError(error) {
  if (error && error.code === 1) return 'denied' // PERMISSION_DENIED
  if (error && error.code === 3) return 'timeout' // TIMEOUT
  return 'unavailable' // POSITION_UNAVAILABLE or anything else
}

/**
 * The person's position, only after they ask for it (FR34).
 *   status 'idle'         nothing asked yet
 *   status 'asking'       waiting for the permission prompt or the position
 *   status 'ready'        point = { lat, lng, accuracy }
 *   status 'denied'       the person (or the browser) refused permission
 *   status 'unavailable'  the device could not find a position
 *   status 'timeout'      it took too long
 *   status 'unsupported'  this browser has no geolocation
 * request() asks once. clear() forgets the position.
 *
 * The position is kept in React state only. It is never put in storage, never logged and never sent anywhere.
 */
export function useMyLocation() {
  const [state, setState] = useState(IDLE)
  const requestId = useRef(0)

  // Leaving the page cancels an answer that is still on its way
  useEffect(
    () => () => {
      requestId.current += 1
    },
    []
  )

  const request = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setState({ status: 'unsupported', point: null })
      return
    }

    requestId.current += 1
    const id = requestId.current

    setState({ status: 'asking', point: null })

    // One reading, no watching. A cached position is not accepted (maximumAge 0).
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (id !== requestId.current) return

        setState({
          status: 'ready',
          point: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy
          }
        })
      },
      (error) => {
        if (id !== requestId.current) return
        setState({ status: statusForError(error), point: null })
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
    )
  }, [])

  const clear = useCallback(() => {
    // A newer id makes any answer still on its way get ignored
    requestId.current += 1
    setState(IDLE)
  }, [])

  return { status: state.status, point: state.point, request, clear }
}