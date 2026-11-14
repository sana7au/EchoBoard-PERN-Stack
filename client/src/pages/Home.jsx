import { Link } from 'react-router-dom'

// Temporary placeholder. The full navigation bar arrives in H6 and the real Home in H36.
export default function Home() {
  return (
    <main className="lp-page-in flex min-h-screen items-center justify-center bg-off-white px-5">
      <div className="lp-card max-w-lg p-10 text-center">
        <h1 className="font-heading text-4xl font-bold text-ink-teal">
          Echo<span className="text-deep-teal">Board</span> Home
        </h1>
        <p className="mt-4 text-text-muted">
          The campus overview is built in a later hour. The top navigation bar arrives in H6.
        </p>
        <Link
          to="/"
          className="mt-8 inline-block rounded-full border-2 border-deep-teal bg-white px-6 py-2.5 font-semibold text-deep-teal transition hover:bg-mist"
        >
          Back to the opening page
        </Link>
      </div>
    </main>
  )
}