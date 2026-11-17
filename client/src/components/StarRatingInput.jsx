import { useState } from 'react'
import { Star } from 'lucide-react'
import { RATING_LABELS } from '../lib/postForm.js'

// Hoverable star rating built on real radio buttons, so the arrow keys and screen readers work.
export default function StarRatingInput({ value, onChange, invalid = false, describedBy }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value

  return (
    <div>
      <div
        role="radiogroup"
        aria-label="Rating, from 1 to 5 stars"
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onMouseLeave={() => setHover(0)}
        className="flex items-center gap-1"
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <label
            key={star}
            onMouseEnter={() => setHover(star)}
            className="relative cursor-pointer rounded-lg p-1.5 has-focus-visible:outline-2 has-focus-visible:outline-deep-teal"
          >
            <input
              id={`rating-${star}`}
              type="radio"
              name="rating"
              value={star}
              checked={value === star}
              onChange={() => onChange(star)}
              className="sr-only"
            />
            <span className="sr-only">
              {star} {star === 1 ? 'star' : 'stars'}, {RATING_LABELS[star]}
            </span>
            <Star
              size={32}
              aria-hidden="true"
              className={`motion-safe:transition-transform motion-safe:hover:scale-110 ${
                star <= shown ? 'text-[#E69F00]' : 'text-[#d8d2c3]'
              }`}
              fill={star <= shown ? 'currentColor' : 'none'}
            />
          </label>
        ))}
      </div>

      <p aria-hidden="true" className="mt-1 h-5 text-sm font-medium text-text-muted">
        {shown ? `${shown} of 5: ${RATING_LABELS[shown]}` : 'Tap a star to rate'}
      </p>
    </div>
  )
}