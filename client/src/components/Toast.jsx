import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { BadgeCheck, CircleAlert, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const VARIANTS = {
  success: { Icon: BadgeCheck, color: '#009E73', label: 'Success' },
  error: { Icon: CircleAlert, color: '#D55E00', label: 'Problem' },
  info: { Icon: Info, color: '#0072B2', label: 'Info' }
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(1)

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback(
    (message, type = 'info') => {
      const id = nextId.current
      nextId.current += 1
      setToasts((list) => [...list.slice(-3), { id, message, type }])
      setTimeout(() => dismiss(id), 4500)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={toast}>
      {children}

      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-70 flex w-[min(92vw,22rem)] flex-col gap-2"
      >
        {toasts.map((item) => {
          const variant = VARIANTS[item.type] || VARIANTS.info
          const Icon = variant.Icon

          return (
            <div
              key={item.id}
              role="status"
              className="ui-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3 shadow-lg"
              style={{ borderColor: variant.color }}
            >
              <Icon
                size={20}
                className="mt-0.5 shrink-0"
                style={{ color: variant.color }}
                aria-hidden="true"
              />
              <p className="flex-1 text-sm text-text-main">
                <span className="sr-only">{variant.label}: </span>
                {item.message}
              </p>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss message"
                className="rounded-full p-1 text-text-muted hover:bg-mist"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const toast = useContext(ToastContext)

  if (!toast) {
    throw new Error('useToast must be used inside ToastProvider')
  }

  return toast
}