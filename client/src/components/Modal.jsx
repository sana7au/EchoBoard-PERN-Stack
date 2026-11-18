import { useRef } from 'react'
import { X } from 'lucide-react'
import { useFocusTrap } from '../lib/useFocusTrap.js'

const SIZES = { md: 'max-w-md', lg: 'max-w-lg' }

// One dialog shell for the report, edit and delete windows: backdrop, focus trap, Escape and a close button.
// It matches the look of the login window (AuthGateModal).
export default function Modal({ titleId, title, icon: Icon, onClose, size = 'md', children }) {
  const dialogRef = useRef(null)

  useFocusTrap(dialogRef, true, onClose)

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center p-4 sm:items-center">
      <div className="ui-fade absolute inset-0 bg-ink-teal/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`ui-slide-up relative max-h-[92svh] w-full ${SIZES[size]} overflow-y-auto rounded-2xl border border-[#e7e1d3] bg-white p-6 shadow-2xl`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-full p-2 text-text-muted transition hover:bg-mist"
        >
          <X size={20} aria-hidden="true" />
        </button>

        <div className="flex items-center gap-3 pr-8">
          {Icon && (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist text-deep-teal">
              <Icon size={22} aria-hidden="true" />
            </span>
          )}
          <h2 id={titleId} className="font-heading text-2xl font-bold text-ink-teal">
            {title}
          </h2>
        </div>

        <div className="mt-4">{children}</div>
      </div>
    </div>
  )
}