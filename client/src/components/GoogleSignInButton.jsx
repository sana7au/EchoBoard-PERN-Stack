import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'

// "Sign in with Google" button (Google Identity Services).
//
// How it works: the page asks the server whether Google sign-in is set up (GET /api/auth/providers). If it is,
// Google's script draws its own button. After the person picks a Google account, Google hands the page an ID
// token (the credential). onCredential(credential) receives it, and the caller sends it to POST /api/auth/google,
// where the server checks it with Google and signs the person in.
// If the server has no GOOGLE_CLIENT_ID, or the script cannot load, nothing breaks: the email form still works.

const GSI_SRC = 'https://accounts.google.com/gsi/client'

let scriptPromise = null
let providersPromise = null
let initializedFor = ''
let handler = null

function loadGoogleScript() {
  if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve(window.google)

  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GSI_SRC
      script.async = true
      script.defer = true
      script.onload = () => resolve(window.google)
      script.onerror = () => {
        scriptPromise = null
        script.remove()
        reject(new Error('The Google script could not be loaded.'))
      }
      document.head.appendChild(script)
    })
  }

  return scriptPromise
}

function getProviders() {
  if (!providersPromise) {
    providersPromise = api('/auth/providers', { auth: false, silent: true }).catch((error) => {
      providersPromise = null
      throw error
    })
  }

  return providersPromise
}

// Google wants initialize() once per page, so the callback goes through a shared handler
function initialize(google, clientId) {
  if (initializedFor === clientId) return

  google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (handler && response && response.credential) handler(response.credential)
    },
    cancel_on_tap_outside: true
  })

  initializedFor = clientId
}

/**
 * text: 'signup_with' (Sign up with Google) or 'signin_with' (Sign in with Google)
 * onCredential: called with the Google ID token
 * disabled: true while another request of the form is running
 */
export default function GoogleSignInButton({ text = 'signin_with', onCredential, disabled = false }) {
  const holderRef = useRef(null)
  const latest = useRef(onCredential)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'off' | 'failed'

  useEffect(() => {
    latest.current = onCredential
  })

  useEffect(() => {
    let cancelled = false

    async function draw() {
      try {
        const providers = await getProviders()

        if (cancelled) return

        if (!providers.google) {
          setStatus('off')
          return
        }

        const google = await loadGoogleScript()

        if (cancelled || !holderRef.current) return

        initialize(google, providers.google.clientId)
        handler = (credential) => latest.current(credential)

        holderRef.current.replaceChildren()
        google.accounts.id.renderButton(holderRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text,
          logo_alignment: 'left',
          width: Math.round(Math.min(400, Math.max(200, holderRef.current.offsetWidth)))
        })

        setStatus('ready')
      } catch {
        if (!cancelled) setStatus('failed')
      }
    }

    draw()

    return () => {
      cancelled = true
      handler = null
    }
  }, [text])

  return (
    <div className={status === 'off' ? 'hidden' : 'space-y-3'}>
      <div className="flex items-center gap-3 text-xs text-text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-[#e7e1d3]" />
        or
        <span className="h-px flex-1 bg-[#e7e1d3]" />
      </div>

      <div ref={holderRef} className={`flex min-h-11 justify-center ${disabled ? 'pointer-events-none opacity-60' : ''}`} />

      {status === 'failed' && (
        <p className="text-center text-xs text-text-muted">
          Google sign-in could not load. Check your connection or use your email and password.
        </p>
      )}
    </div>
  )
}