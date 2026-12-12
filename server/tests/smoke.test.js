import test from 'node:test'
import assert from 'node:assert/strict'

const API = (process.env.API_URL || 'http://localhost:5000').replace(/\/+$/, '')
const PASSWORD = process.env.DEMO_PASSWORD || 'Demo@1234'
const run = Date.now()

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${API}/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  let data = null
  try { data = await response.json() } catch { data = null }
  return { status: response.status, data }
}

async function login(email) {
  const { status, data } = await call('POST', '/auth/login', { body: { email, password: PASSWORD } })
  assert.equal(status, 200, `login failed for ${email}`)
  return data.token
}

const tokens = {}
const postBody = (content, extra = {}) => ({ category: 'facility', target: 'Library', rating: 3, content, ...extra })

test('setup: demo accounts can log in', async () => {
  tokens.student = await login('student@students.au.edu.pk')
  tokens.moderator = await login('moderator@au.edu.pk')
  tokens.admin = await login('admin@au.edu.pk')
})

test('health route reports the database as connected', async () => {
  const { status, data } = await call('GET', '/health')
  assert.equal(status, 200)
  assert.equal(data.database, 'connected')
})

test('email rules: student, guest, lookalike domain and invalid', async () => {
  const check = async (email) => (await call('POST', '/auth/check-email', { body: { email } })).data.status
  assert.equal(await check('sana@students.au.edu.pk'), 'student')
  assert.equal(await check('ali@mit.edu'), 'student')
  assert.equal(await check('sara@gmail.com'), 'guest')
  assert.equal(await check('fake@edu.example.com'), 'guest')
  assert.equal(await check('name@@bad'), 'invalid')
})

test('role guards: no token, wrong role and right role', async () => {
  const feed = await call('GET', '/posts')
  const anyPost = feed.data.posts[0].id

  assert.equal((await call('GET', '/staff/queue')).status, 401)
  assert.equal((await call('GET', '/staff/queue', { token: tokens.student })).status, 403)
  assert.equal((await call('GET', '/staff/queue', { token: tokens.moderator })).status, 200)
  assert.equal((await call('GET', '/staff/analytics/summary', { token: tokens.moderator })).status, 403)
  assert.equal((await call('GET', '/staff/analytics/summary', { token: tokens.admin })).status, 200)
  assert.equal((await call('POST', `/posts/${anyPost}/upvote`, { token: tokens.admin })).status, 403)
  assert.equal((await call('POST', `/posts/${anyPost}/upvote`, { token: tokens.moderator })).status, 403)
})

test('anonymity: the feed never returns author or voter hashes', async () => {
  const { data } = await call('GET', '/posts')
  const text = JSON.stringify(data).toLowerCase()
  assert.ok(!text.includes('author_hash') && !text.includes('authorhash') && !text.includes('voter_hash'))
})

test('masking: phone numbers and emails are hidden before saving', async () => {
  const content = `Call me on 0300-1234567 or mail test${run}@gmail.com about the broken light near the library door.`
  const { status, data } = await call('POST', '/posts', { token: tokens.student, body: postBody(content) })
  assert.equal(status, 201)
  assert.equal(data.masked, true)
  assert.ok(!data.post.content.includes('1234567') && !data.post.content.includes('@gmail.com'))
})

test('moderation hold: a banned word sends the post to the queue', async () => {
  const content = `This cafeteria is shit and nobody cares about it, run ${run} number two.`
  const { status, data } = await call('POST', '/posts', { token: tokens.student, body: postBody(content, { target: 'Cafeteria' }) })
  assert.equal(status, 201)
  assert.equal(data.post.status, 'held')
})

test('rate limit: a pseudonym cannot post more than 5 times per hour', async () => {
  const sentences = [
    'The study rooms on the second floor stay locked even during exam week.',
    'Bus timings from the main gate change every day without any notice to students.',
    'Lab computers in room 4 run very slowly and freeze while compiling code.',
    'The reading hall needs more power sockets for laptops and phone chargers.',
    'Drinking water near the sports ground is warm and tastes strange lately.',
    'Cafeteria queues are far too long between lectures and the menu never changes.',
    'Notice boards are outdated, they still show the timetable of the last semester.'
  ]
  const statuses = []
  for (const sentence of sentences) {
    statuses.push((await call('POST', '/posts', { token: tokens.student, body: postBody(`${sentence} (${run})`) })).status)
  }
  assert.ok(statuses.includes(429), `expected a 429, got ${statuses.join(', ')}`)
})

test('me too counts once per person', async () => {
  const { data } = await call('GET', '/posts?sort=newest&limit=5')
  const id = data.posts.find((post) => !post.mine).id
  await call('POST', `/posts/${id}/upvote`, { token: tokens.student })
  const first = (await call('GET', `/posts/${id}`, { token: tokens.student })).data.post.upvotes
  await call('POST', `/posts/${id}/upvote`, { token: tokens.student })
  const second = (await call('GET', `/posts/${id}`, { token: tokens.student })).data.post.upvotes
  assert.equal(second, first)
})

test('one vote per poll, even with two parallel requests', async () => {
  const list = await call('GET', '/polls?status=open', { token: tokens.student })
  const summary = list.data.polls.find((poll) => poll.type === 'single' || poll.pollType === 'single') || list.data.polls[0]
  const detail = await call('GET', `/polls/${summary.id}`, { token: tokens.student })
  const optionId = detail.data.poll.options[0].id
  const send = () => call('POST', `/polls/${summary.id}/vote`, { token: tokens.student, body: { optionIds: [optionId] } })
  const results = await Promise.all([send(), send()])
  const accepted = results.filter((result) => result.status >= 200 && result.status < 300).length
  assert.ok(accepted <= 1, `both votes were accepted: ${results.map((r) => r.status).join(', ')}`)
  assert.equal((await send()).status >= 400, true)
})

test('guests and visitors cannot vote', async () => {
  const list = await call('GET', '/polls?status=open')
  const id = list.data.polls[0].id
  assert.equal((await call('POST', `/polls/${id}/vote`, { body: { optionIds: [] } })).status, 401)
})