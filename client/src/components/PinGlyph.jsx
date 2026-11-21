import { PIN_INFO, countLabel, pinGeometry } from '../lib/pinStyle.js'

// One pin drawn from the shared shape data (used by the legend). kind: positive, neutral, negative or none.
// size is in pixels. count adds the number badge.
export default function PinGlyph({ kind, size = 32, count = 0 }) {
  const safeKind = PIN_INFO[kind] ? kind : 'none'
  const geometry = pinGeometry(safeKind)
  const [ShapeTag, shapeProps] = geometry.shape

  return (
    <span className={`eb-pin eb-pin--${safeKind} eb-pin--static`} style={{ '--eb-pin-size': `${size}px` }}>
      <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
        <ShapeTag className="eb-pin-shape" {...shapeProps} />
        {geometry.glyph.map(([GlyphTag, glyphProps], index) => (
          <GlyphTag key={index} className="eb-pin-glyph" {...glyphProps} />
        ))}
      </svg>
      {count > 0 && <span className="eb-pin-count">{countLabel(count)}</span>}
    </span>
  )
}