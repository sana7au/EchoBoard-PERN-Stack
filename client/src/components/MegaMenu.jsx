import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { gateStatus } from '../lib/gates.js'

const itemClass =
  'flex w-full items-start gap-3 rounded-xl p-3 text-left transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

// Icon, title, lock and one-line description (also used by the mobile drawer)
export function MenuItemBody({ item, locked }) {
  const Icon = item.icon

  return (
    <>
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mist text-deep-teal">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-teal">
          {item.title}
          {locked && (
            <>
              <Lock size={13} aria-hidden="true" />
              <span className="sr-only">(locked)</span>
            </>
          )}
        </span>
        <span className="mt-0.5 block text-xs leading-snug text-text-muted">{item.description}</span>
      </span>
    </>
  )
}

export default function MegaMenu({ menu }) {
  const { user, requireAction } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [open, setOpen] = useState(false)
  const wrapperRef = useRef(null)
  const buttonRef = useRef(null)
  const openTimer = useRef(null)
  const closeTimer = useRef(null)
  const pointerType = useRef('mouse')
  const panelId = useId()

  const active = location.pathname.startsWith(menu.base)

  useEffect(
    () => () => {
      clearTimeout(openTimer.current)
      clearTimeout(closeTimer.current)
    },
    []
  )

  const clearTimers = () => {
    clearTimeout(openTimer.current)
    clearTimeout(closeTimer.current)
  }

  // Hover only applies to a real mouse. Touch uses tap to open.
  const handlePointerEnter = (event) => {
    if (event.pointerType !== 'mouse') return
    clearTimeout(closeTimer.current)
    openTimer.current = setTimeout(() => setOpen(true), 120)
  }

  const handlePointerLeave = (event) => {
    if (event.pointerType !== 'mouse') return
    clearTimeout(openTimer.current)
    closeTimer.current = setTimeout(() => setOpen(false), 200)
  }

  // Keyboard (Enter or Space) and touch toggle. A mouse click keeps it open.
  const handleClick = (event) => {
    clearTimers()
    const fromMouse = event.detail > 0 && pointerType.current === 'mouse'
    setOpen(fromMouse ? true : (current) => !current)
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && open) {
      setOpen(false)
      if (buttonRef.current) buttonRef.current.focus()
    }
  }

  const handleBlur = (event) => {
    if (wrapperRef.current && !wrapperRef.current.contains(event.relatedTarget)) {
      setOpen(false)
    }
  }

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={open ? panelId : undefined}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType
        }}
        onClick={handleClick}
        className={`relative flex items-center gap-1 rounded-full px-2.5 py-2 text-sm font-medium text-ink-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal after:absolute after:inset-x-2.5 after:-bottom-0.5 after:h-0.5 after:rounded after:bg-deep-teal after:transition-transform ${
          active ? 'after:scale-x-100' : 'after:scale-x-0'
        }`}
      >
        {menu.label}
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id={panelId}
          className="ui-panel-in absolute left-1/2 top-full z-50 w-88 -translate-x-1/2 pt-2"
        >
          <div className="lp-card p-2">
            {menu.items.map((item) => {
              const status = gateStatus(user, item.gate)
              const locked = status !== 'ok'

              if (!locked) {
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setOpen(false)}
                    className={itemClass}
                  >
                    <MenuItemBody item={item} locked={false} />
                  </Link>
                )
              }

              return (
                <button
                  key={item.path}
                  type="button"
                  className={itemClass}
                  onClick={() => {
                    setOpen(false)
                    requireAction(item.gate, () => navigate(item.path))
                  }}
                >
                  <MenuItemBody item={item} locked />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}