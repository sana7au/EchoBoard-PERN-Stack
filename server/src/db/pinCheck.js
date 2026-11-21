import pool from './pool.js'

// H21 check: puts demo posts on your buildings so the map shows every pin state.
//
//   node src/db/pinCheck.js            adds demo posts (and first removes the ones from an earlier run)
//   node src/db/pinCheck.js --clean    only removes the demo posts
//
// Run it from the server folder. The demo posts use the author hash prefix "pincheck-", so they are easy to
// find and remove. npm run db:reset also removes them. Buildings are used in order of their code, and the
// patterns below repeat if there are more buildings than patterns.

const PREFIX = 'pincheck-'
const clean = process.argv.includes('--clean')

const SCORES = { positive: 0.6, neutral: 0, negative: -0.6 }
const RATINGS = { positive: 5, neutral: 3, negative: 1 }
const TEXTS = {
  positive: 'Everything here works well and the staff are helpful.',
  neutral: 'It is fine here. Nothing special and nothing wrong.',
  negative: 'This keeps breaking and nobody seems to fix it.'
}

// kind null means "no feedback", so that building stays empty (the dashed pin).
// The last pattern has more than 99 posts, to check the "99+" badge.
const PATTERNS = [
  { kind: 'positive', count: 3 },
  { kind: 'neutral', count: 2 },
  { kind: 'negative', count: 4 },
  { kind: null, count: 0 },
  { kind: 'negative', count: 1 },
  { kind: 'positive', count: 12 },
  { kind: 'neutral', count: 1 },
  { kind: 'negative', count: 100 }
]

async function removeDemoPosts() {
  // Me-too votes and reports on these posts go with them (ON DELETE CASCADE)
  const removed = await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])
  return removed.rowCount
}

async function run() {
  const removed = await removeDemoPosts()

  if (removed > 0) console.log(`Removed ${removed} earlier demo posts.`)

  if (clean) {
    console.log('Demo posts removed. Nothing was added.')
    return
  }

  const buildings = await pool.query('SELECT id, code, name FROM buildings ORDER BY code ASC')

  if (buildings.rowCount === 0) {
    throw new Error('There are no buildings. Run npm run db:reset first.')
  }

  console.log(`\nAdding demo posts to ${buildings.rowCount} buildings:\n`)

  for (const [index, building] of buildings.rows.entries()) {
    const pattern = PATTERNS[index % PATTERNS.length]

    if (!pattern.kind) {
      console.log(`  ${building.name.padEnd(34)} no feedback (empty dashed pin)`)
      continue
    }

    // One statement adds all the posts of this building. Published, so they show on the map at once.
    await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status, building_id, editable_until)
       SELECT $1::text || '-' || g::text,
              'facility',
              $2::text,
              $3::smallint,
              $4::text || ' (demo ' || g::text || ')',
              $5::text,
              $6::double precision,
              'published',
              $7::uuid,
              NOW()
       FROM generate_series(1, $8::int) AS g`,
      [
        `${PREFIX}${building.code}`,
        building.name.slice(0, 100),
        RATINGS[pattern.kind],
        TEXTS[pattern.kind],
        pattern.kind,
        SCORES[pattern.kind],
        building.id,
        pattern.count
      ]
    )

    console.log(`  ${building.name.padEnd(34)} ${String(pattern.count).padStart(3)} ${pattern.kind} posts`)
  }

  console.log('\nDone. Open /map to see the pins. Remove the demo posts with: node src/db/pinCheck.js --clean')
}

run()
  .catch((error) => {
    console.error('Pin check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })