import Sentiment from 'sentiment'

// Blends the star rating with a text score into one label for every post (FR9).
// Stars carry more weight because they are an explicit signal from the student.
const RATING_WEIGHT = 0.6
const TEXT_WEIGHT = 0.4
const POSITIVE_AT = 0.2
const NEGATIVE_AT = -0.2

const analyzer = new Sentiment()

const NEUTRAL = Object.freeze({ label: 'neutral', score: 0 })

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

// Returns { label, score }. Never throws: any problem gives neutral with score 0,
// so a scoring failure can never block a post.
export function scorePost({ content, rating } = {}) {
  try {
    if (process.env.FORCE_SENTIMENT_FAIL === 'true') {
      throw new Error('Forced sentiment failure (test flag)')
    }

    if (typeof content !== 'string') {
      throw new Error('Content must be text')
    }

    const stars = Number(rating)

    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new Error('Rating must be a whole number from 1 to 5')
    }

    // 1 star = -1, 3 stars = 0, 5 stars = +1
    const ratingScore = (stars - 3) / 2

    // comparative is the AFINN score divided by word count, so long posts are not favoured
    const textScore = clamp(analyzer.analyze(content).comparative / 2, -1, 1)

    const blended = RATING_WEIGHT * ratingScore + TEXT_WEIGHT * textScore

    if (!Number.isFinite(blended)) {
      throw new Error('Sentiment score is not a number')
    }

    const score = Math.round(clamp(blended, -1, 1) * 1000) / 1000

    let label = 'neutral'
    if (score >= POSITIVE_AT) label = 'positive'
    else if (score <= NEGATIVE_AT) label = 'negative'

    return { label, score }
  } catch (error) {
    console.error('Sentiment scoring failed, saving as neutral:', error.message)
    return { ...NEUTRAL }
  }
}