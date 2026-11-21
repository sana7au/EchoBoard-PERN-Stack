import { PIN_INFO, PIN_ORDER } from '../lib/pinStyle.js'
import PinGlyph from './PinGlyph.jsx'

const iconBox = 'flex h-11 w-11 shrink-0 items-center justify-center'

// The legend of the campus map. It uses the same shapes as the pins, so the two always match.
export default function MapLegend() {
  return (
    <section aria-labelledby="map-legend-title" className="lp-card p-5">
      <h2 id="map-legend-title" className="font-heading text-lg font-bold text-ink-teal">
        Legend
      </h2>
      <p className="mt-1 text-sm text-text-muted">
        Color and shape show the average feedback of a building. Every pin also has a number, so the map can be read
        without color.
      </p>

      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PIN_ORDER.map((kind) => (
          <li key={kind} className="flex items-center gap-3">
            <span className={iconBox}>
              <PinGlyph kind={kind} size={34} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink-teal">{PIN_INFO[kind].label}</span>
              <span className="block text-xs text-text-muted">{PIN_INFO[kind].shapeName}</span>
            </span>
          </li>
        ))}

        <li className="flex items-center gap-3">
          <span className={iconBox}>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-ink-teal px-1.5 text-[11px] font-bold leading-none text-white shadow">
              12
            </span>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink-teal">Number badge</span>
            <span className="block text-xs text-text-muted">Feedback posts at the building (99+ for more)</span>
          </span>
        </li>

        <li className="flex items-center gap-3">
          <span className={iconBox}>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-deep-teal bg-vanilla text-sm font-bold text-ink-teal shadow">
              3
            </span>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink-teal">Cream bubble</span>
            <span className="block text-xs text-text-muted">Several buildings close together. Click it or zoom in to split it.</span>
          </span>
        </li>
      </ul>
    </section>
  )
}