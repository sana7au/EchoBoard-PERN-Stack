// Text math for the clustering engine (H25, FR10). Pure functions: no database, no network.
//
// Posts are turned into TF-IDF vectors and compared with cosine similarity:
//   TF   how often a word appears in a post (damped with 1 + ln(count), so repeating a word does not dominate)
//   IDF  how rare a word is among the posts being compared (a word in every post says little)
//   cosine similarity  0 means nothing in common, 1 means the same words with the same weights

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'am', 'it', 'its', 'this', 'that', 'these', 'those',
  'i', 'we', 'you', 'they', 'he', 'she', 'my', 'our', 'your', 'their', 'me', 'us', 'them',
  'there', 'here', 'so', 'too', 'very', 'just', 'also', 'than', 'then', 'when', 'while', 'again',
  'always', 'every', 'many', 'much', 'can', 'could', 'will', 'would', 'should', 'do', 'does', 'did',
  'has', 'have', 'had', 'get', 'gets', 'got', 'please', 'really', 'still', 'even', 'only', 'some', 'any',
  'all', 'more', 'most', 'about', 'into', 'out', 'up', 'down', 'over', 'after', 'before', 'during',
  'because', 'hidden'
])

// "not working" and "working" mean opposite things, so negations stay in the vectors.
// They are only left out of auto titles, where "Lab 3: not, ac" would read badly.
const NEGATIONS = new Set(['no', 'not', 'never'])

// Lowercase words without punctuation, stopwords and one-letter noise. Numbers are kept ("Lab 3").
// The masking marker [hidden] (FR7) is removed first. \p{L} keeps letters of any alphabet, not only a to z.
export function plainTokens(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/\[hidden\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token && !STOPWORDS.has(token) && (token.length > 1 || /\d/.test(token)))
}

// A very light stemmer: "batteries" becomes "battery", "labs" becomes "lab". Nothing cleverer is needed here.
function stem(token) {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1)
  return token
}

export function tokenize(text) {
  return plainTokens(text).map(stem)
}

function buildVector(tokens, idf) {
  const counts = new Map()

  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1)
  }

  const vector = new Map()
  let sumSquares = 0

  for (const [term, count] of counts) {
    const weight = (1 + Math.log(count)) * idf.get(term)
    vector.set(term, weight)
    sumSquares += weight * weight
  }

  return { vector, norm: Math.sqrt(sumSquares) }
}

function cosine(a, b) {
  if (a.norm === 0 || b.norm === 0) return 0

  const [small, large] = a.vector.size <= b.vector.size ? [a.vector, b.vector] : [b.vector, a.vector]
  let dot = 0

  for (const [term, weight] of small) {
    const other = large.get(term)
    if (other) dot += weight * other
  }

  return dot / (a.norm * b.norm)
}

/**
 * The similarity of one text to each of a list of other texts, as numbers from 0 to 1 (same order as otherTexts).
 * The IDF is worked out from the texts being compared (the query and the others together).
 */
export function tfidfSimilarities(queryText, otherTexts) {
  const documents = [queryText, ...otherTexts].map(tokenize)
  const total = documents.length

  // In how many texts does each word appear?
  const documentFrequency = new Map()

  for (const tokens of documents) {
    for (const term of new Set(tokens)) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1)
    }
  }

  // Smoothed IDF: never zero, so a word found in every text still counts a little
  const idf = new Map()

  for (const [term, frequency] of documentFrequency) {
    idf.set(term, Math.log((total + 1) / (frequency + 1)) + 1)
  }

  const vectors = documents.map((tokens) => buildVector(tokens, idf))
  const query = vectors[0]

  return vectors.slice(1).map((vector) => cosine(query, vector))
}

/**
 * The words that appear in the most posts, for the title of a new issue.
 * excludeTexts: text whose words are left out (the target, which the title already shows).
 */
export function topKeywords(texts, { exclude = [], limit = 3 } = {}) {
  const skip = new Set(exclude.flatMap((text) => plainTokens(text)))
  const documentFrequency = new Map()
  const totalFrequency = new Map()

  for (const text of texts) {
    const tokens = plainTokens(text).filter(
      (token) => token.length >= 3 && !skip.has(token) && !NEGATIONS.has(token) && !/^\d+$/.test(token)
    )

    for (const token of tokens) {
      totalFrequency.set(token, (totalFrequency.get(token) || 0) + 1)
    }

    for (const token of new Set(tokens)) {
      documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1)
    }
  }

  return [...documentFrequency.keys()]
    .sort(
      (a, b) =>
        documentFrequency.get(b) - documentFrequency.get(a) ||
        totalFrequency.get(b) - totalFrequency.get(a) ||
        a.localeCompare(b)
    )
    .slice(0, limit)
}

// "Lab 3: broken, working, hot". The title column holds 150 characters.
export function makeTitle(target, keywords) {
  const base = String(target || 'Campus').trim()
  const title = keywords.length > 0 ? `${base}: ${keywords.join(', ')}` : base

  return title.slice(0, 150)
}

// The words that two texts have in common, for the duplicate panel ("why were these two grouped together?").
// Short words, numbers and negations are left out, so the list reads like keywords.
export function sharedKeywords(textA, textB, limit = 5) {
  const countWords = (text) => {
    const counts = new Map()

    for (const token of plainTokens(text)) {
      if (token.length < 3 || NEGATIONS.has(token) || /^\d+$/.test(token)) continue
      counts.set(token, (counts.get(token) || 0) + 1)
    }

    return counts
  }

  const a = countWords(textA)
  const b = countWords(textB)

  return [...a.keys()]
    .filter((token) => b.has(token))
    .sort((x, y) => b.get(y) + a.get(y) - (b.get(x) + a.get(x)) || x.localeCompare(y))
    .slice(0, limit)
}