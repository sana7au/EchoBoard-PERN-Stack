// Text similarity (0 to 1) like PostgreSQL's pg_trgm similarity(), written in plain JavaScript.
// Each word is padded with spaces and cut into 3-letter pieces. The score is shared pieces / all pieces.
// It is used to refuse a near-identical post from the same pseudonym (FR duplicate detection).

function trigrams(text) {
  const set = new Set()
  const words = String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

  for (const word of words) {
    const padded = `  ${word} `

    for (let index = 0; index <= padded.length - 3; index += 1) {
      set.add(padded.slice(index, index + 3))
    }
  }

  return set
}

export function similarity(a, b) {
  const first = trigrams(a)
  const second = trigrams(b)

  if (first.size === 0 || second.size === 0) return 0

  let shared = 0
  for (const piece of first) if (second.has(piece)) shared += 1

  return shared / (first.size + second.size - shared)
}