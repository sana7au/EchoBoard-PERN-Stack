// Helpers for the analytics heatmap (H32).
//
// Color scale of the plan (Section 5.1): negative orange, neutral vanilla, positive deep teal.
// Real scores rarely reach -1 or +1 (stars and words are blended), so the scale is stretched:
// a score of +/- SCALE_LIMIT already gets the full color.

export const SCALE_LIMIT = 0.6

const NEGATIVE = [213, 94, 0] // #D55E00
const NEUTRAL = [246, 233, 201] // #F6E9C9
const POSITIVE = [15, 118, 110] // #0F766E
const INK = [19, 78, 74] // #134E4A
const WHITE = [255, 255, 255]

const mix = (a, b, t) => a.map((value, index) => Math.round(value + (b[index] - value) * t))

function luminance([r, g, b]) {
  const channel = (value) => {
    const s = value / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }

  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a, b) {
  const la = luminance(a)
  const lb = luminance(b)

  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const css = (rgb) => `rgb(${rgb.join(',')})`

// Background and text color of one cell. The text color is whichever of ink or white reads better.
export function cellStyle(score) {
  const t = Math.max(-1, Math.min(1, score / SCALE_LIMIT))
  const rgb = t < 0 ? mix(NEUTRAL, NEGATIVE, -t) : mix(NEUTRAL, POSITIVE, t)
  const text = contrast(rgb, INK) >= contrast(rgb, WHITE) ? INK : WHITE

  return { backgroundColor: css(rgb), color: css(text) }
}

// +0.32, -0.45, 0.00
export function formatScore(score) {
  const value = Math.round(score * 100) / 100

  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`
}

// A day such as 2026-11-16 is read as a local calendar day (not UTC), so the label never shifts by one day
const parseDay = (day) => new Date(`${day}T00:00:00`)

// 16 Nov
export function formatWeekShort(day) {
  return parseDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

// 16 Nov to 22 Nov 2026
export function formatWeekRange(day) {
  const start = parseDay(day)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)

  const from = start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const to = end.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

  return `${from} to ${to}`
}

// One key per cell (a department row without an id is "none")
export const cellKey = (departmentId, weekStart) => `${departmentId || 'none'}|${weekStart}`