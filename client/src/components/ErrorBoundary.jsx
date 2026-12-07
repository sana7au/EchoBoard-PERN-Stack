import { Component } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'

// The 500 page. If any screen crashes while it draws, React would normally show a blank white page.
// This catches the crash and shows a friendly page instead. It uses plain links and no app context, so it still
// works when the crash was in the navigation bar or in a provider.
//
// resetKey: when it changes (the person goes to another page), the error is cleared so they are never stuck.
export default class ErrorBoundary extends Component {
  state = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error) {
    return { error }
  }

  // A new resetKey (the person went to another page) clears the error, so they are never stuck on it
  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey }
    }

    return null
  }

  componentDidCatch(error, info) {
    console.error('EchoBoard screen crashed:', error, info.componentStack)
  }

  render() {
    const { error } = this.state

    if (!error) return this.props.children

    return (
      <main className="flex min-h-svh items-center justify-center bg-off-white px-5 py-10">
        <div role="alert" className="lp-card w-full max-w-lg p-8 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fbece1] text-[#D55E00]">
            <TriangleAlert size={28} aria-hidden="true" />
          </span>

          <p className="mt-4 font-heading text-5xl font-bold text-deep-teal">500</p>
          <h1 className="mt-2 font-heading text-2xl font-bold text-ink-teal">Something went wrong</h1>
          <p className="mt-2 text-sm text-text-muted">
            This page hit an unexpected problem. Nothing you posted or voted was lost. Try again, or go back to the
            home page.
          </p>

          {import.meta.env.DEV && (
            <pre className="mt-4 max-h-32 overflow-auto rounded-xl bg-mist p-3 text-left text-xs text-ink-teal">
              {String(error && error.message ? error.message : error)}
            </pre>
          )}

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-center">
            <a
              href="/home"
              className="inline-flex h-11 items-center justify-center rounded-full border-2 border-deep-teal bg-white px-6 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
            >
              Go to Home
            </a>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
            >
              <RotateCcw size={15} aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </main>
    )
  }
}