// Password rules for the sign-up form. The server runs the same rules (server/src/utils/password.js) and has the
// final word. This copy only powers the live checklist and the strength meter. Keep the two files in sync.
//
// Required: 8 to 72 bytes, upper and lower case, a number, a symbol, not a common password,
// and no part of the email name inside the password.
// Levels: weak (0 to 2 rules pass), fair (3 to 5 pass), good (all pass), strong (all pass and 12 or more characters)

export const MIN_LENGTH = 8
export const MAX_BYTES = 72
export const STRONG_LENGTH = 12

const COMMON = new Set([
  'password', 'passw0rd', 'passcode', 'letmein', 'welcome', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm',
  'azerty', 'admin', 'administrator', 'root', 'login', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball',
  'basketball', 'cricket', 'sunshine', 'princess', 'master', 'hello', 'freedom', 'whatever', 'shadow',
  'superman', 'batman', 'trustno', 'starwars', 'secret', 'changeme', 'default', 'guest', 'test', 'testing',
  'abc', 'abcd', 'abcdef', 'qazwsx', 'internet', 'computer', 'michael', 'jordan', 'charlie', 'liverpool',
  'pakistan', 'lahore', 'karachi', 'islamabad', 'rawalpindi', 'university', 'student', 'students', 'campus',
  'airuniversity', 'echoboard', 'unmuted', 'demo', 'welcome', 'bismillah', 'allah', 'mohammad', 'muhammad'
])

// Letters people swap in to dodge a blocklist: P@ssw0rd becomes password
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' }

function reduceToWord(password) {
  const swapped = [...password.toLowerCase()].map((char) => LEET[char] || char).join('')
  return swapped.replace(/[^a-z]/g, '')
}

function isCommon(password) {
  const lower = password.toLowerCase()

  if (COMMON.has(lower)) return true

  const word = reduceToWord(password)

  // A common word with only digits or symbols around it (Password123!, qwerty2024) is still common
  return (
    word.length >= 3 &&
    [...COMMON].some((entry) => entry.length >= 4 && (word === entry || (word.startsWith(entry) && word.length - entry.length <= 3)))
  )
}

// The name part of the email, in whole and in pieces (sana.khan@x.edu gives sanakhan, sana and khan)
function emailWords(email) {
  const local = String(email || '').split('@')[0].toLowerCase()
  const words = new Set()

  const whole = local.replace(/[^a-z0-9]/g, '')
  if (whole.length >= 4) words.add(whole)

  for (const piece of local.split(/[._+-]/)) {
    const clean = piece.replace(/[^a-z0-9]/g, '')
    if (clean.length >= 4) words.add(clean)
  }

  return [...words]
}

const RULES = [
  {
    id: 'length',
    label: `${MIN_LENGTH} to ${MAX_BYTES} characters`,
    problem: `Use ${MIN_LENGTH} to ${MAX_BYTES} characters.`,
    test: (password) => [...password].length >= MIN_LENGTH && new TextEncoder().encode(password).length <= MAX_BYTES
  },
  {
    id: 'case',
    label: 'An uppercase and a lowercase letter',
    problem: 'Include an uppercase and a lowercase letter.',
    test: (password) => /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password)
  },
  {
    id: 'number',
    label: 'A number',
    problem: 'Include a number.',
    test: (password) => /\p{N}/u.test(password)
  },
  {
    id: 'symbol',
    label: 'A symbol such as ! @ # ?',
    problem: 'Include a symbol such as ! @ # or ?.',
    test: (password) => /[^\p{L}\p{N}\s]/u.test(password)
  },
  {
    id: 'common',
    label: 'Not a common password',
    problem: 'Avoid common passwords such as "password" or "qwerty123".',
    test: (password) => !isCommon(password)
  },
  {
    id: 'personal',
    label: 'Does not contain your email name',
    problem: 'Do not use the name part of your email in the password.',
    test: (password, email) => {
      const lower = password.toLowerCase()
      return !emailWords(email).some((word) => lower.includes(word))
    }
  }
]

/**
 * checkPassword(password, email) returns
 *   { ok, level, rules: [{ id, label, passed }], problems: [text of each failed rule] }
 */
export function checkPassword(password, email = '') {
  const value = typeof password === 'string' ? password : ''

  const rules = RULES.map((rule) => ({ id: rule.id, label: rule.label, passed: rule.test(value, email) }))
  const passedCount = rules.filter((rule) => rule.passed).length
  const ok = passedCount === rules.length

  let level = 'weak'
  if (ok) level = [...value].length >= STRONG_LENGTH ? 'strong' : 'good'
  else if (passedCount >= 3) level = 'fair'

  const problems = RULES.filter((rule, index) => !rules[index].passed).map((rule) => rule.problem)

  return { ok, level, rules, problems }
}