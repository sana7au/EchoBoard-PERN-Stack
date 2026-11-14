import { Eye } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'

// Shown to guests on every app page (plan step 9: view-only banner + Verify button)
export default function GuestBanner() {
  const { user, openGate } = useAuth()

  if (!user || user.role !== 'guest') return null

  return (
    <div role="status" className="border-b border-[#e7e1d3] bg-vanilla">
      <div className="mx-auto flex max-w-300 flex-col items-start gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm text-text-main">
          <Eye size={18} className="mt-0.5 shrink-0 text-ink-teal" aria-hidden="true" />
          <span>
            <strong>View-only mode.</strong> Guests can browse everything but cannot post, vote or
            report.
          </span>
        </p>
        <button
          type="button"
          onClick={() =>
            openGate({
              mode: 'join',
              notice: 'Use your university email (it must end in .edu) to get a student account.'
            })
          }
          className="shrink-0 rounded-full bg-deep-teal px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
        >
          Verify a university email
        </button>
      </div>
    </div>
  )
}