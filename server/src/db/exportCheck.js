import pool from './pool.js'
import config from '../config/env.js'

// H35 check: the CSV has no identity columns, hides small groups, survives Excel, and follows the filters.
//
//   node src/db/exportCheck.js
//
// The server must be running (npm run dev) and the demo accounts must exist (npm run db:reset).
// Run it from the server folder. It builds a small world inside its OWN department (code ZZ6) straight in the
// database, calls the real API and reads the file with its own small CSV reader. Everything is removed at the end.
//
// The test world (all in the ZZ6 department):
//   last week      6 facility posts with tricky text + 2 course posts = 8 posts   (shown)
//   two weeks ago  3 facility posts                                                (hidden: fewer than MIN_GROUP_SIZE)
//   plus 1 held post and 1 rejected post last week (never exported)
// MIN_GROUP_SIZE must be 4, 5 or 6 for this check (the default is 5).

const BASE = `http://localhost:${config.port}/api`
const DEPT_CODE = 'ZZ6'
const PREFIX = 'exportcheck-'

const EXPECTED_HEADERS = [
  'Date posted',
  'Week starting (Monday)',
  'Department',
  'Category',
  'Target',
  'Building',
  'Floor',
  'Room',
  'Rating (1-5)',
  'Sentiment',
  'Sentiment score',
  'Me too',
  'Issue',
  'Issue status',
  'Feedback'
]

const FORMULA = '=HYPERLINK("http://example.test","click me")'
const MESSY = 'Water, again "no water"\nin the second floor'
const URDU = 'کیفے ٹیریا میں پانی نہیں ہے'
const DASH = '- starts with a dash'
const PLUS = '+1 for more seats'
const WITH_ISSUE = 'Plain post with issue'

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

async function callRaw(path, token) {
  let response

  try {
    response = await fetch(`${BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  } catch {
    throw new Error(`Cannot reach the server at ${BASE}. Start it first with npm run dev.`)
  }

  return { status: response.status, headers: response.headers, text: await response.text() }
}

async function login(email) {
  const response = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: config.demoPassword })
  }).catch(() => null)

  if (!response || response.status !== 200) {
    throw new Error(`Could not log in as ${email}. Is the server running, and did you run npm run db:reset?`)
  }

  const body = await response.json()
  return body.token
}

// A small CSV reader (RFC 4180), written separately from the server code: quotes, doubled quotes,
// commas and line breaks inside quotes, CRLF or LF between rows
function parseCsv(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const rows = []
  let row = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\r') {
      // the \n that follows ends the row
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows
}

async function removeDemo() {
  await pool.query('DELETE FROM posts WHERE author_hash LIKE $1', [`${PREFIX}%`])

  const found = await pool.query('SELECT id FROM departments WHERE code = $1', [DEPT_CODE])

  if (found.rowCount > 0) {
    await pool.query('DELETE FROM clusters WHERE department_id = $1', [found.rows[0].id])
    await pool.query('DELETE FROM departments WHERE id = $1', [found.rows[0].id])
  }
}

async function run() {
  const min = config.minGroupSize

  if (min < 4 || min > 6) {
    throw new Error('MIN_GROUP_SIZE must be 4, 5 or 6 for this check. Set it back to 5 in server/.env.')
  }

  await removeDemo()

  const admin = await login('admin@au.edu.pk')
  const moderator = await login('moderator@au.edu.pk')
  const student = await login('student@students.au.edu.pk')

  const department = (
    await pool.query(`INSERT INTO departments (code, name) VALUES ($1, 'Export check department') RETURNING id`, [DEPT_CODE])
  ).rows[0].id

  const issue = (
    await pool.query(
      `INSERT INTO clusters (title, category, target, status, department_id)
       VALUES ('Export check issue', 'facility', 'Export check', 'in_progress', $1)
       RETURNING id`,
      [department]
    )
  ).rows[0].id

  // weeksBack 1 = last week, 2 = two weeks ago. hour keeps the posts in a known order inside the week.
  let counter = 0

  const addPost = async ({ category = 'facility', score, content, status = 'published', weeksBack, hour, clusterId = null }) => {
    counter += 1
    const label = score >= 0.2 ? 'positive' : score <= -0.2 ? 'negative' : 'neutral'

    const inserted = await pool.query(
      `INSERT INTO posts
         (author_hash, category, target, rating, content, sentiment_label, sentiment_score, status,
          department_id, cluster_id, cluster_checked_at, editable_until, created_at)
       VALUES ($1, $2, 'Export check', 3, $3, $4, $5, $6, $7, $8, NOW(), NOW(),
               date_trunc('week', NOW()) - ($9::int * INTERVAL '1 week') + INTERVAL '1 day' + ($10::int * INTERVAL '1 hour'))
       RETURNING id`,
      [`${PREFIX}${counter}`, category, content, label, score, status, department, clusterId, weeksBack, hour]
    )

    return inserted.rows[0].id
  }

  await addPost({ score: -0.5, content: FORMULA, weeksBack: 1, hour: 1 })
  await addPost({ score: -0.5, content: MESSY, weeksBack: 1, hour: 2 })
  await addPost({ score: -0.5, content: URDU, weeksBack: 1, hour: 3 })
  await addPost({ score: -0.5, content: DASH, weeksBack: 1, hour: 4 })
  await addPost({ score: 0.5, content: PLUS, weeksBack: 1, hour: 5 })
  const issuePost = await addPost({ score: 0.5, content: WITH_ISSUE, weeksBack: 1, hour: 6, clusterId: issue })

  await addPost({ category: 'course', score: 0.5, content: 'Plain course post one', weeksBack: 1, hour: 7 })
  await addPost({ category: 'course', score: 0.5, content: 'Plain course post two', weeksBack: 1, hour: 8 })

  for (const number of [1, 2, 3]) {
    await addPost({ score: -0.5, content: `Older plain post ${number}`, weeksBack: 2, hour: number })
  }

  await addPost({ score: -0.5, content: 'Held post must not be exported', status: 'held', weeksBack: 1, hour: 9 })
  await addPost({ score: -0.5, content: 'Rejected post must not be exported', status: 'rejected', weeksBack: 1, hour: 10 })

  await pool.query(
    `INSERT INTO post_votes (post_id, activity_hash) VALUES ($1, 'exportcheck-v1'), ($1, 'exportcheck-v2')`,
    [issuePost]
  )

  const lastMonday = (
    await pool.query(`SELECT to_char(date_trunc('week', NOW()) - INTERVAL '1 week', 'YYYY-MM-DD') AS week`)
  ).rows[0].week

  const scope = `departmentId=${department}`

  console.log('\nWho may ask')

  check((await callRaw('/staff/export.csv')).status === 401, 'No login answers 401')
  check((await callRaw('/staff/export.csv', student)).status === 403, 'A student gets 403')
  check((await callRaw('/staff/export.csv', moderator)).status === 403, 'A moderator gets 403 (admin only)')

  console.log('\nThe file')

  const all = await callRaw(`/staff/export.csv?${scope}`, admin)
  check(all.status === 200, 'An admin gets the file')
  check((all.headers.get('content-type') || '').startsWith('text/csv'), 'The content type is text/csv')
  check(/attachment; filename="echoboard-feedback-\d{4}-\d{2}-\d{2}\.csv"/.test(all.headers.get('content-disposition') || ''), 'It downloads as a dated .csv file')
  check((all.headers.get('cache-control') || '').includes('no-store'), 'It is never cached')
  check(all.text.charCodeAt(0) === 0xfeff, 'It starts with a UTF-8 byte order mark (Excel reads Urdu correctly)')
  check(all.text.endsWith('\r\n'), 'Rows end with CRLF')
  check(!/(^|[^\r])\n(?=(?:[^"]*"[^"]*")*[^"]*$)/.test(all.text.slice(1)), 'No bare line break separates two rows')

  const rows = parseCsv(all.text)
  check(JSON.stringify(rows[0]) === JSON.stringify(EXPECTED_HEADERS), 'The header row has the expected columns')
  check(rows[0].every((name) => !/hash|author|user|email|(^|\s)id$/i.test(name)), 'No column holds an identity (no author, user, hash, email or id)')
  check(!all.text.includes(PREFIX), 'The author hash values are nowhere in the file')

  const header = Object.fromEntries(rows[0].map((name, index) => [name, index]))
  const data = rows.slice(1)
  const at = (row, name) => row[header[name]]

  check(data.length === 8, `The 8 posts of the shown week are exported, got ${data.length}`)
  check(data.every((row) => row.length === EXPECTED_HEADERS.length), 'Every row has 15 fields (commas and line breaks stay inside their cell)')
  check(all.headers.get('x-export-rows') === '8' && all.headers.get('x-export-hidden') === '3', 'The headers say 8 exported and 3 left out')
  check(all.headers.get('x-export-truncated') === 'false', 'Nothing was cut off by the row limit')
  check(!data.some((row) => /Held post|Rejected post/.test(at(row, 'Feedback'))), 'Held and rejected posts are not exported')
  check(!data.some((row) => at(row, 'Feedback').startsWith('Older plain post')), 'The small group (3 posts) is left out')

  const times = data.map((row) => at(row, 'Date posted'))
  check(times.every((time, index) => index === 0 || time <= times[index - 1]), 'The newest post is first')
  check(data.every((row) => at(row, 'Week starting (Monday)') === lastMonday), `Every row says the week starts on ${lastMonday}`)
  check(data.every((row) => at(row, 'Department') === 'Export check department'), 'The department name is on every row')

  console.log('\nExcel safety')

  const feedback = data.map((row) => at(row, 'Feedback'))
  check(feedback.includes(`'${FORMULA}`), 'A cell that starts with = gets a leading apostrophe (no formula runs)')
  check(feedback.includes(`'${DASH}`), 'A cell that starts with - gets a leading apostrophe')
  check(feedback.includes(`'${PLUS}`), 'A cell that starts with + gets a leading apostrophe')
  check(feedback.includes(MESSY), 'Commas, quotes and a line break survive the round trip')
  check(feedback.includes(URDU), 'Urdu text survives the round trip')
  check(feedback.includes('Plain course post one'), 'Plain text is left untouched')

  const negative = data.find((row) => at(row, 'Feedback') === `'${DASH}`)
  check(at(negative, 'Sentiment score') === '-0.5', 'A negative number is written as a number, not as text')
  check(at(negative, 'Rating (1-5)') === '3' && at(negative, 'Sentiment') === 'Negative' && at(negative, 'Category') === 'Facility', 'Rating, sentiment and category are filled in')

  const linked = data.find((row) => at(row, 'Feedback') === WITH_ISSUE)
  check(at(linked, 'Me too') === '2', 'The me-too count is exported')
  check(at(linked, 'Issue') === 'Export check issue' && at(linked, 'Issue status') === 'In progress', 'The issue title and status are exported')
  check(at(data[0], 'Issue') === '' && at(data[0], 'Building') === '', 'Empty values are empty cells')

  console.log('\nFilters')

  const facility = await callRaw(`/staff/export.csv?${scope}&category=facility`, admin)
  check(parseCsv(facility.text).length - 1 === 6, 'category=facility: the 6 facility posts of the shown week')
  check(facility.headers.get('x-export-hidden') === '3', 'category=facility: the 3 older posts are left out')

  const course = await callRaw(`/staff/export.csv?${scope}&category=course`, admin)
  check(parseCsv(course.text).length === 1, 'category=course: 2 posts is too few, so only the header row is left')
  check(course.headers.get('x-export-rows') === '0' && course.headers.get('x-export-hidden') === '2', 'category=course: the headers say 0 exported and 2 left out')

  const future = await callRaw(`/staff/export.csv?${scope}&from=2999-12-31`, admin)
  check(future.status === 200 && parseCsv(future.text).length === 1 && future.headers.get('x-export-hidden') === '0', 'A start date far in the future gives a header-only file')

  const sentiment = await callRaw(`/staff/export.csv?${scope}&sentiment=positive`, admin)
  const positiveRows = parseCsv(sentiment.text).slice(1)
  check(positiveRows.every((row) => row[header.Sentiment] === 'Positive'), 'sentiment=positive keeps only positive posts')

  for (const [name, path] of [
    ['an unknown category', 'category=bogus'],
    ['an unknown sentiment', 'sentiment=bogus'],
    ['a department id that is not an id', 'departmentId=not-an-id'],
    ['a date that does not exist', 'from=2026-13-40'],
    ['from later than to', 'from=2026-05-02&to=2026-05-01']
  ]) {
    const bad = await callRaw(`/staff/export.csv?${path}`, admin)
    check(bad.status === 400 && bad.text.includes('VALIDATION_ERROR'), `${name} answers 400`)
  }

  console.log(`\n${checks} checks, ${failures} failed.`)
  console.log(failures === 0 ? 'All checks passed. The CSV is anonymous, safe for Excel and follows the filters.' : 'Some checks failed.')

  if (failures > 0) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Export check failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await removeDemo()
    await pool.end()
  })