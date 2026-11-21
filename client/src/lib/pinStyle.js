// The pin design of the campus map (H21).
//
// Every pin shows its meaning in THREE ways, so color is never the only signal:
//   positive  green   circle with a check mark
//   neutral   grey    square with a dash
//   negative  orange  triangle with an exclamation mark
//   none      white   empty dashed circle (the building has no feedback yet)
// plus a count badge with the number of feedback posts.
//
// The colors are the colorblind-safe palette of the project (see the plan, section 5.1).
// They live in index.css (.eb-pin--positive and so on). This file only holds the shapes and the words.

export const PIN_ORDER = ['positive', 'neutral', 'negative', 'none']

export const PIN_INFO = {
  positive: { label: 'Mostly positive', short: 'Positive', shapeName: 'Circle with a check mark' },
  neutral: { label: 'Mixed or neutral', short: 'Neutral', shapeName: 'Square with a dash' },
  negative: { label: 'Mostly negative', short: 'Negative', shapeName: 'Triangle with an exclamation mark' },
  none: { label: 'No feedback yet', short: 'No feedback', shapeName: 'Empty dashed circle' }
}

// Each shape is drawn inside a 40 by 40 box. Every glyph is a stroked line, so one CSS rule styles them all.
// [tag, attributes]
const GEOMETRY = {
  positive: {
    shape: ['circle', { cx: 20, cy: 20, r: 17 }],
    glyph: [['path', { d: 'M12 20.5l5.5 5.5L28 15' }]]
  },
  neutral: {
    shape: ['rect', { x: 4, y: 4, width: 32, height: 32, rx: 7 }],
    glyph: [['path', { d: 'M12 20h16' }]]
  },
  negative: {
    shape: ['path', { d: 'M20 4L37 34H3Z' }],
    glyph: [
      ['path', { d: 'M20 15v8' }],
      ['path', { d: 'M20 28h.01' }]
    ]
  },
  none: {
    shape: ['circle', { cx: 20, cy: 20, r: 15 }],
    glyph: []
  }
}

export function pinGeometry(kind) {
  return GEOMETRY[kind] || GEOMETRY.none
}

// Which pin a building gets. A building without published feedback has no sentiment, so it gets the empty pin.
export function kindOf(stats) {
  if (!stats || stats.posts === 0 || !PIN_INFO[stats.sentiment]) return 'none'
  return stats.sentiment
}

export function countLabel(count) {
  return count > 99 ? '99+' : String(count)
}

function attributes(values) {
  return Object.entries(values)
    .map(([name, value]) => `${name}="${value}"`)
    .join(' ')
}

// The pin as an HTML string for a Leaflet divIcon. Only fixed numbers and known names go into it,
// never text from a building, so nothing can inject markup.
export function pinMarkup(kind, count = 0) {
  const safeKind = PIN_INFO[kind] ? kind : 'none'
  const geometry = pinGeometry(safeKind)
  const [shapeTag, shapeProps] = geometry.shape
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0

  const glyph = geometry.glyph
    .map(([tag, props]) => `<${tag} class="eb-pin-glyph" ${attributes(props)}/>`)
    .join('')

  const badge = safeCount > 0 ? `<span class="eb-pin-count">${countLabel(safeCount)}</span>` : ''

  return (
    `<span class="eb-pin eb-pin--${safeKind}">` +
    `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">` +
    `<${shapeTag} class="eb-pin-shape" ${attributes(shapeProps)}/>${glyph}</svg>` +
    `${badge}</span>`
  )
}