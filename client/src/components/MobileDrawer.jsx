import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, ChevronDown, LogOut, Settings, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useNotifications } from '../context/NotificationsContext.jsx'
import { ROLE_LABELS, gateStatus } from '../lib/gates.js'
import { useFocusTrap } from '../lib/useFocusTrap.js'
import { MenuItemBody } from './MegaMenu.jsx'

const itemClass =
  'flex w-full items-start gap-3 rounded-xl p-3 text-left transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

export default function MobileDrawer({ menus, onClose }) {
  const { user, openGate, signOut, requireAction } = useAuth()
  const { unreadCount } = useNotifications()
  const navigate = useNavigate()
  const panelRef = useRef(null)
  const [expanded, setExpanded] = useState(null)

  useFocusTrap(panelRef, true, onClose)

  return (
    <div className="fixed inset-0 z-55 min-[900px]:hidden">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close menu"
        onClick={onClose}
        className="ui-fade absolute inset-0 bg-ink-teal/50"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="ui-slide-left absolute right-0 top-0 flex h-full w-[min(88vw,22rem)] flex-col bg-off-white shadow-2xl"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#e7e1d3] px-4">
          <span className="font-heading text-2xl font-bold text-ink-teal">
            Echo<span className="text-deep-teal">Board</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-full p-2 text-ink-teal hover:bg-mist"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Mobile" className="flex-1 overflow-y-auto p-3">
          <Link
            to="/home"
            onClick={onClose}
            className="block rounded-xl px-3 py-3 text-sm font-semibold text-ink-teal hover:bg-mist"
          >
            Home
          </Link>

          {menus.map((menu) => {
            const isOpen = expanded === menu.id

            return (
              <div key={menu.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded(isOpen ? null : menu.id)}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm font-semibold text-ink-teal hover:bg-mist"
                >
                  {menu.label}
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                <div hidden={!isOpen} className="pb-2 pl-2">
                  {menu.items.map((item) => {
                    const locked = gateStatus(user, item.gate) !== 'ok'

                    if (!locked) {
                      return (
                        <Link key={item.path} to={item.path} onClick={onClose} className={itemClass}>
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
                          onClose()
                          requireAction(item.gate, () => navigate(item.path))
                        }}
                      >
                        <MenuItemBody item={item} locked />
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        <div className="shrink-0 border-t border-[#e7e1d3] p-4">
          {user ? (
            <div className="space-y-3">
              <div>
                <p className="truncate text-sm font-semibold text-ink-teal">{user.email}</p>
                <p className="text-xs text-text-muted">{ROLE_LABELS[user.role]}</p>
              </div>

              {user.role === 'guest' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    openGate({
                      mode: 'join',
                      notice: 'Use your university email (it must end in .edu) to get a student account.'
                    })
                  }}
                  className="w-full rounded-full bg-deep-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink-teal"
                >
                  Verify a university email
                </button>
              )}
              {user.role === 'student' && (
                <Link
                  to="/notifications"
                  onClick={onClose}
                  className="flex w-full items-center justify-between rounded-full border-2 border-deep-teal bg-white px-4 py-2.5 text-sm font-semibold text-deep-teal hover:bg-mist"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell size={16} aria-hidden="true" />
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#D55E00] px-2 py-0.5 text-[11px] font-bold leading-none text-white">
                      {unreadCount > 99 ? '99+' : unreadCount}
                      <span className="sr-only"> unread</span>
                    </span>
                  )}
                </Link>
              )}
              <Link
                to="/account"
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-4 py-2.5 text-sm font-semibold text-deep-teal hover:bg-mist"
              >
                <Settings size={16} aria-hidden="true" />
                Account
              </Link>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  signOut()
                }}
                className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-4 py-2.5 text-sm font-semibold text-deep-teal hover:bg-mist"
              >
                <LogOut size={16} aria-hidden="true" />
                Log out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose()
                openGate({ mode: 'join' })
              }}
              className="w-full rounded-full bg-deep-teal px-4 py-3 text-sm font-semibold text-white hover:bg-ink-teal"
            >
              Login / Join
            </button>
          )}
        </div>
      </div>
    </div>
  )
}