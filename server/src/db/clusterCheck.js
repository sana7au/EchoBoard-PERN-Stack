import pool from './pool.js'
import config from '../config/env.js'
import { tfidfSimilarities } from '../utils/cluster.js'
import { clusterPost, clusterPostSafe } from '../utils/clusterPost.js'

// H25 check: seed sentences about ONE problem form ONE issue, an unrelated post does not join it,
// and a broken clustering step does not block (or lose) a post.
//
//   node src/db/clusterCheck.js          run the check and remove the test data
//   node src/db/clusterCheck.js --keep   keep the test posts and the issue, so you can look at them in pgAdmin
//
// Run it from the server folder. The test posts use the author hash prefix "clustercheck-".
// The server does not need to be running.

const PREFIX = 'clustercheck-'
const keep = process.argv.includes('--keep')

let checks = 0
let failures = 0

function check(ok, text) {
  checks += 1

  if (!ok) {
    failures += 1
    console.log(`  FAIL  ${text}`)
  } else {
    console.log(`  PASS  ${text}`)
  }
}

// Three posts about one problem (different words, same problem), then one unrelated post in the same building
const SENTENCES = [
  { key: 'A1', target: 'Lab 3', text: 'The AC in Lab 3 is not working, the room is very hot.' },
  { key: 'A2', target: 'Lab 3', text: 'AC not working in Lab 3 again, it is too hot to study.' },
  { key: 'A3', target: 'Lab 3', text: 'Lab 3 AC is broken and the room gets very hot.' },
  { key: 'B1', target: 'Seminar room', text: 'The projector in the seminar room keeps flickering during lectures.' }
]

async function removeDemo() {
  const issues = await pool.query(
    'SELECT DISTINCT cluster_id FROM posts WHERE author_hash LIKE $1 AND cluster_id IS NOT NULL',
    [`${PREFIX}%`]
  )

  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  if (issues.rowCount > 0) {
    // Status history rows go with the issue (ON DELETE CASCADE)
    await pool.query('DELETE FROM clusters WHERE id = ANY($1::uuid[])', [issues.rows.map((row) => row.cluster_id)])
  }
}

async function addPost(building, item, minutesAgo) {
  const inserted = await pool.query(
    `INSERT INTO posts
       (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
        building_id, department_id, editable_until, created_at)
     VALUES ($1, 'facility', $2, 1, $3, 'negative', -0.6, 'published', $4, $5, NOW(),
             NOW() - ($6::int * INTERVAL '1 minute'))
     RETURNING id`,
    [`${PREFIX}${item.key}`, item.target, item.text, building.id, building.department_id, minutesAgo]
  )

  return inserted.rows[0].id
}

async function clusterOf(postId) {
  const result = await pool.query('SELECT cluster_id, cluster_checked_at FROM posts WHERE id = $1', [postId])
  return result.rows[0]
}

async function run() {
  await removeDemo()

  const building = (await pool.query('SELECT id, department_id, name FROM buildings ORDER BY code ASC LIMIT 1')).rows[0]

  if (!building) throw new Error('There are no buildings. Run npm run db:reset first.')

  console.log(`Threshold: ${config.clusterThreshold}. Test building: ${building.name}\n`)

  // How similar are the sentences? This is the table to look at when tuning CLUSTER_THRESHOLD.
  console.log('Similarity of each sentence to the first one:')
  const scores = tfidfSimilarities(
    SENTENCES[0].text,
    SENTENCES.slice(1).map((item) => item.text)
  )
  SENTENCES.slice(1).forEach((item, index) => {
    console.log(`  ${SENTENCES[0].key} vs ${item.key}: ${scores[index].toFixed(3)}`)
  })
  console.log('')

  // Posts are saved oldest first, and clustered in that order (the order they would arrive in)
  const ids = {}
  for (const [index, item] of SENTENCES.entries()) {
    ids[item.key] = await addPost(building, item, SENTENCES.length - index)
  }

  const outcomes = {}
  for (const item of SENTENCES) {
    outcomes[item.key] = await clusterPost(ids[item.key])
    console.log(`  ${item.key}: ${outcomes[item.key].outcome}${outcomes[item.key].similarity != null ? ` (similarity ${outcomes[item.key].similarity})` : ''}`)
  }
  console.log('')

  check(outcomes.A1.outcome === 'unclustered', 'The first AC post waits alone (one post is not an issue)')
  check(outcomes.A2.outcome === 'created', 'The second AC post makes a new issue with the first')
  check(outcomes.A3.outcome === 'joined', 'The third AC post joins that issue')
  check(outcomes.B1.outcome === 'unclustered', 'The projector post does not join the AC issue')

  const a1 = await clusterOf(ids.A1)
  const a2 = await clusterOf(ids.A2)
  const a3 = await clusterOf(ids.A3)
  const b1 = await clusterOf(ids.B1)

  check(a1.cluster_id && a1.cluster_id === a2.cluster_id && a2.cluster_id === a3.cluster_id, 'All three AC posts are in the same issue')
  check(b1.cluster_id === null, 'The projector post is in no issue')
  check(Boolean(b1.cluster_checked_at), 'The projector post is marked as checked (the retry job leaves it alone)')

  if (a1.cluster_id) {
    const issue = (await pool.query('SELECT * FROM clusters WHERE id = $1', [a1.cluster_id])).rows[0]
    const history = await pool.query('SELECT old_status, new_status, note FROM cluster_status_history WHERE cluster_id = $1', [
      a1.cluster_id
    ])

    console.log(`\n  Issue title: "${issue.title}"`)
    console.log(`  Status: ${issue.status}, reports: ${issue.report_count}, average sentiment: ${issue.avg_sentiment}\n`)

    check(issue.report_count === 3, 'The issue counts 3 reports')
    check(issue.status === 'open', 'The issue starts as open')
    check(issue.title.startsWith('Lab 3'), 'The title starts with the target')
    check(history.rowCount === 1 && history.rows[0].old_status === null, 'The timeline has its first history row')
  }

  // A broken clustering step must not lose or block a post
  process.env.FORCE_CLUSTER_FAIL = 'true'
  const brokenId = await addPost(building, { key: 'E1', target: 'Lab 3', text: 'AC in Lab 3 is broken, it is hot in here.' }, 0)
  const broken = await clusterPostSafe(brokenId)
  delete process.env.FORCE_CLUSTER_FAIL

  const saved = await clusterOf(brokenId)

  check(broken.outcome === 'failed', 'A forced failure is caught (clusterPostSafe does not throw)')
  check(saved !== undefined && saved.cluster_id === null && saved.cluster_checked_at === null, 'The post is still saved and waits for the retry job')

  // The retry step handles it once the failure is gone
  const retried = await clusterPostSafe(brokenId)
  check(retried.outcome === 'joined', 'Without the failure, the waiting post joins the AC issue')

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed.' : 'Some checks failed. Look at the similarity table and CLUSTER_THRESHOLD.')

  if (failures > 0) process.exitCode = 1

  if (keep) {
    console.log('\nTest data kept. Remove it with: node src/db/clusterCheck.js (without --keep)')
  }
}

run()
  .catch((error) => {
    console.error('Cluster check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    if (!keep) await removeDemo()
    await pool.end()
  })