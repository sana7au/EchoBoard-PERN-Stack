// Text cleaning, personal-detail masking (FR7) and banned-word scan (FR8)

const HIDDEN = '[hidden]'

// ---------------------------------------------------------------
// Cleaning: strips HTML tags and control characters (plan Section 8.2)
// ---------------------------------------------------------------
export function cleanText(value) {
  return (
    String(value)
      .replace(/<\/?[A-Za-z][^>]*>/g, ' ')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

// ---------------------------------------------------------------
// Masking. Order matters: emails and links first, then ID numbers, phones,
// registration numbers, and finally a title followed by a name.
// Pattern masking cannot catch every name. The post form says this honestly.
// ---------------------------------------------------------------
const MASK_PATTERNS = [
  // Email addresses
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,

  // Web links (with a scheme or www, then bare domains with common endings)
  /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|edu|gov|info|pk|io|co|me|app|dev)\b(?:\/[^\s<>"']*)?/gi,

  // CNIC style numbers (35202-1234567-1 or 13 digits in a row)
  /\b\d{5}-\d{7}-\d\b/g,
  /\b\d{13}\b/g,

  // Phone numbers: +92 formats, 03xx formats, landlines with a dash, other +country numbers
  /(?:\+|00)92[\s-]?0?3\d{2}[\s-]?\d{7}\b/g,
  /\b0?3\d{2}[\s-]?\d{7}\b/g,
  /\b0\d{2,3}-\d{6,8}\b/g,
  /\+\d{1,3}[\s-]?\d[\d\s-]{7,12}\d\b/g,

  // Registration numbers: "reg no 245207", BSCS-24-123, 2024-CS-045, F24-CS-045, 24F-1234
  /\breg(?:istration)?\.?\s*(?:no\.?|number|#)?\s*[:-]?\s*\d{5,8}\b/gi,
  /\b[A-Za-z]{2,6}-\d{2}-\d{2,4}\b/g,
  /\b\d{2,4}-[A-Za-z]{2,6}-\d{2,4}\b/g,
  /\b[A-Za-z]\d{2}-[A-Za-z]{2,6}-\d{2,4}\b/g,
  /\b\d{2}[A-Za-z]-\d{3,5}\b/g,

  // A title followed by a name: Dr. Ahmed, Prof Sana Khan, Sir Ali, Mam Sara
  /\b(?:[Dd]r|[Pp]rof(?:essor)?|[Ss]ir|[Mm]a['’]?am|[Mm]adam|[Mm]rs|[Mm]r|[Mm]s|[Mm]iss|[Ee]ngr)\.?\s+[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2}/g
]

// Returns { text, masked, count }
export function maskPersonalDetails(input) {
  let text = String(input)
  let count = 0

  for (const pattern of MASK_PATTERNS) {
    text = text.replace(pattern, () => {
      count += 1
      return HIDDEN
    })
  }

  return { text, masked: count > 0, count }
}

// ---------------------------------------------------------------
// Banned words (FR8). A match sends the post to the moderation queue as "held".
// This is a starter list (profanity and threats). Add hate-speech terms and
// Roman Urdu words here yourself, so no slurs need to be pasted into this plan.
// Single words match whole words only. Phrases match with flexible spacing.
// ---------------------------------------------------------------
const BANNED_WORDS = [
  'fuck',
  'fucking',
  'fucker',
  'motherfucker',
  'shit',
  'bitch',
  'bastard',
  'asshole',
  'slut',
  'whore',
  'rapist',
  'kill yourself',
  'kill you',
  'kys'
]

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const BANNED_PATTERNS = BANNED_WORDS.map((word) => ({
  word,
  pattern: new RegExp(`\\b${escapeRegex(word).replace(/\s+/g, '\\s+')}\\b`, 'i')
}))

// Returns the list of banned words found (empty array means clean)
export function findBannedWords(text) {
  return BANNED_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ word }) => word)
}