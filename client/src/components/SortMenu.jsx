import { useEffect, useRef, useState } from 'react'
import { ArrowDownUp, Check, ChevronDown } from 'lucide-react'
import { SORT_OPTIONS } from '../lib/feed.js'

// Sort dropdown. Keyboard: Enter or Arrow Down opens, arrows move, Enter picks, Escape closes.
export default function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const itemRefs = useRef([])

  const current = SORT_OPTIONS.find((option) => option.value === value) || SORT_OPTIONS[0]

  // Close on outside click
  useEffect(() => {
    if (!open) return undefined

    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Move focus to the selected item when the menu opens
  useEffect(() => {
    if (!open) return

    const index = Math.max(0, SORT_OPTIONS.findIndex((option) => option.value === value))
    const item = itemRefs.current[index]
    if (item) item.focus()
  }, [open, value])

  const closeAndReturnFocus = () => {
    setOpen(false)
    if (buttonRef.current) buttonRef.current.focus()
  }

  const focusItem = (index) => {
    const count = SORT_OPTIONS.length
    const item = itemRefs.current[(index + count) % count]
    if (item) item.focus()
  }

  const onMenuKeyDown = (event) => {
    const index = itemRefs.current.indexOf(document.activeElement)

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItem(index + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItem(index - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusItem(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusItem(SORT_OPTIONS.length - 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeAndReturnFocus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const pick = (optionValue) => {
    onChange(optionValue)
    closeAndReturnFocus()
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((isOpen) => !isOpen)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className="inline-flex h-11 w-full min-w-48 items-center gap-2 rounded-full border border-[#e7e1d3] bg-white px-4 text-sm font-medium text-text-main transition hover:border-deep-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
      >
        <ArrowDownUp size={16} aria-hidden="true" className="text-deep-teal" />
        <span className="sr-only">Sort by: </span>
        <span className="flex-1 text-left">{current.label}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="ui-panel-in absolute right-0 top-full z-40 w-72 max-w-[85vw] pt-2">
          <div role="menu" aria-label="Sort feedback" onKeyDown={onMenuKeyDown} className="lp-card p-2">
            {SORT_OPTIONS.map((option, index) => {
              const selected = option.value === value

              return (
                <button
                  key={option.value}
                  ref={(element) => {
                    itemRefs.current[index] = element
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => pick(option.value)}
                  className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-mist focus-visible:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-deep-teal">
                    {selected && <Check size={16} aria-hidden="true" />}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink-teal">{option.label}</span>
                    <span className="block text-xs text-text-muted">{option.description}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}