import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, LogOut, Menu as MenuIcon, Search, Settings, ShieldCheck, User as UserIcon } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useNotifications } from '../context/NotificationsContext.jsx'
import { ROLE_LABELS } from '../lib/gates.js'
import { getMenus } from '../lib/menu.js'
import MegaMenu from './MegaMenu.jsx'
import MobileDrawer from './MobileDrawer.jsx'
import GlobalSearch from './GlobalSearch.jsx'

const iconButton =
  'relative flex h-10 w-10 items-center justify-center rounded-full text-ink-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

const dropdownItem =
  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-text-main transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal'

function AvatarMenu() {
  const { user, signOut, openGate } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    const onPointerDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Account menu"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
        className="flex h-10 w-10 items-center justify-center rounded-full bg-deep-teal text-sm font-bold uppercase text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
      >
        {user.email.charAt(0)}
      </button>

      {open && (
        <div className="ui-panel-in absolute right-0 top-full z-50 w-64 pt-2">
          <div className="lp-card p-2">
            <div className="border-b border-[#e7e1d3] px-3 pb-2 pt-1">
              <p className="truncate text-sm font-semibold text-ink-teal">{user.email}</p>
              <p className="text-xs text-text-muted">{ROLE_LABELS[user.role]}</p>
            </div>

            <div className="pt-1">
            {user.role === 'student' && (<>
              <Link to="/me/activity" onClick={() => setOpen(false)} className={dropdownItem}>
                <UserIcon size={16} aria-hidden="true" />
                My activity
              </Link>
              <Link to="/notifications" onClick={() => setOpen(false)} className={dropdownItem}>
                <Bell size={16} aria-hidden="true" />
                Notifications
              </Link>
            </>
            )}
              <Link to="/account" onClick={() => setOpen(false)} className={dropdownItem}>
                <Settings size={16} aria-hidden="true" />
                Account
              </Link>

              {user.role === 'guest' && (
                <button
                  type="button"
                  className={dropdownItem}
                  onClick={() => {
                    setOpen(false)
                    openGate({
                      mode: 'join',
                      notice: 'Use your university email (it must end in .edu) to get a student account.'
                    })
                  }}
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  Verify university email
                </button>
              )}

              <button
                type="button"
                className={dropdownItem}
                onClick={() => {
                  setOpen(false)
                  signOut()
                }}
              >
                <LogOut size={16} aria-hidden="true" />
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Navbar({ transparentAtTop = false }) {
  const { user, openGate } = useAuth()
  const location = useLocation()
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  const menus = getMenus(user)
  const { unreadCount } = useNotifications()
  const homeActive = location.pathname === '/home'

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

// Open search with / (when not typing in a field) or Ctrl+K / Cmd+K
useEffect(() => {
  const onKeyDown = (event) => {
    const target = event.target
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    const slash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey
    const combo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'

    if (slash || combo) {
      event.preventDefault()
      setSearchOpen(true)
    }
  }

  document.addEventListener('keydown', onKeyDown)
  return () => document.removeEventListener('keydown', onKeyDown)
}, [])

  // Close the drawer after navigating
  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  // Close the drawer if the window grows past the mobile breakpoint
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)')
    const onChange = (event) => {
      if (event.matches) setDrawerOpen(false)
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  let barStyle = 'border-transparent bg-off-white'
  if (scrolled) {
    barStyle = 'border-deep-teal/30 bg-off-white/85 backdrop-blur-md'
  } else if (transparentAtTop) {
    barStyle = 'border-transparent bg-transparent'
  }

  return (
    <>
        <header className={`fixed inset-x-0 top-0 z-50 border-b transition-all duration-300 print:hidden ${barStyle}`}>
        <div className="mx-auto flex h-16 max-w-300 items-center gap-3 px-4">
          <Link to="/home" className="shrink-0 font-heading text-2xl font-bold text-ink-teal">
            Echo<span className="text-deep-teal">Board</span>
          </Link>

          {/* Center: menus (desktop) */}
          <nav
            aria-label="Main"
            className="hidden flex-1 items-center justify-center min-[900px]:flex"
          >
            <Link
              to="/home"
              className={`relative rounded-full px-2.5 py-2 text-sm font-medium text-ink-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal after:absolute after:inset-x-2.5 after:-bottom-0.5 after:h-0.5 after:rounded after:bg-deep-teal after:transition-transform ${
                homeActive ? 'after:scale-x-100' : 'after:scale-x-0'
              }`}
            >
              Home
            </Link>

            {menus.map((menu) => (
              <MegaMenu key={menu.id} menu={menu} />
            ))}
          </nav>

          {/* Right: search and account */}
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Search EchoBoard"
              title="Search (press /)"
              onClick={() => setSearchOpen(true)}
              className={iconButton}
            >
              <Search size={20} aria-hidden="true" />
            </button>

            <div className="hidden items-center gap-1.5 min-[900px]:flex">
              {user ? (
                <>
                  {user.role === 'student' && (
                    <Link
                      to="/notifications"
                      aria-label={
                        unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
                      }
                      className={iconButton}
                    >
                      <Bell size={20} aria-hidden="true" />
                      {unreadCount > 0 && (
                        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D55E00] px-1 text-[10px] font-bold text-white">
                        {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </Link>
                  )}
                  <AvatarMenu />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => openGate({ mode: 'join' })}
                  className="rounded-full bg-deep-teal px-5 py-2 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal"
                >
                  Login / Join
                </button>
              )}
            </div>

            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className={`${iconButton} min-[900px]:hidden`}
            >
              <MenuIcon size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* The drawer sits outside the header on purpose: a blurred header would trap fixed children */}
      {drawerOpen && <MobileDrawer menus={menus} onClose={() => setDrawerOpen(false)} />}
      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
    </>
  )
}