// Rules and options for the post form (H11). The limits match the server (FR5), which checks them again.

export const STEPS = [
  { id: 1, label: 'Topic' },
  { id: 2, label: 'Write' },
  { id: 3, label: 'Review' }
]

export const LIMITS = {
  targetMin: 2,
  targetMax: 100,
  contentMin: 10,
  contentMax: 1000,
  floorMax: 20,
  roomMax: 30
}

export const EMPTY_FORM = {
  category: '',
  target: '',
  rating: 0,
  content: '',
  buildingId: '',
  floor: '',
  room: ''
}

export const CATEGORY_HELP = {
  course: 'A class, a lab session or how a course is run',
  facility: 'Library, cafeteria, hostel, Wi-Fi, labs and other places',
  event: 'A fest, seminar, orientation or sports day',
  faculty: 'Teaching or staff experience. Never type a name.',
  other: 'Anything that does not fit the other categories'
}

// Edit these lists freely. The first match of a course code (CS-332) also tells the server the department.
export const TARGET_SUGGESTIONS = {
  course: ['CS-332', 'CS-325', 'EE-210', 'MGT-101'],
  facility: ['Library', 'Cafeteria', 'Hostel', 'Computer Lab', 'Wi-Fi', 'Sports Complex'],
  event: ['Orientation', 'Annual fest', 'Seminar', 'Sports day'],
  faculty: ['CS-332 instructor', 'EE-210 instructor', 'Teaching quality'],
  other: ['Campus', 'Transport', 'Parking', 'Admission office']
}

export const RATING_LABELS = ['', 'Very bad', 'Poor', 'Okay', 'Good', 'Excellent']

// Which step each server field belongs to (used when the server reports a field problem)
export const FIELD_STEP = {
  category: 1,
  target: 1,
  rating: 2,
  content: 2,
  buildingId: 2,
  floor: 2,
  room: 2
}

// The element to focus for each field when there is a problem
export const FIELD_FOCUS_ID = {
  category: 'category-course',
  target: 'field-target',
  rating: 'rating-1',
  content: 'field-content',
  buildingId: 'field-building',
  floor: 'field-floor',
  room: 'field-room'
}

export function validateTopic(form) {
  const errors = {}
  const target = form.target.trim()

  if (!form.category) {
    errors.category = 'Choose a category.'
  }

  if (target.length < LIMITS.targetMin || target.length > LIMITS.targetMax) {
    errors.target = 'Target must be 2 to 100 characters (for example CS-332, Library or Cafeteria).'
  }

  return errors
}

export function validateWrite(form) {
  const errors = {}
  const content = form.content.trim()

  if (content.length < LIMITS.contentMin) {
    errors.content = 'Write at least 10 characters so others can understand the issue.'
  } else if (content.length > LIMITS.contentMax) {
    errors.content = 'Feedback must be 1000 characters or fewer.'
  }

  if (!Number.isInteger(form.rating) || form.rating < 1 || form.rating > 5) {
    errors.rating = 'Pick a rating from 1 to 5 stars.'
  }

  if (form.floor.trim().length > LIMITS.floorMax) {
    errors.floor = 'Floor must be 20 characters or fewer.'
  }

  if (form.room.trim().length > LIMITS.roomMax) {
    errors.room = 'Room must be 30 characters or fewer.'
  }

  return errors
}

// A friendly early warning only. The server does the real masking, and this check cannot find names.
const DETAIL_CHECKS = [
  { label: 'an email address', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/ },
  { label: 'a web link', pattern: /\b(?:https?:\/\/|www\.)[^\s<>"']+/i },
  { label: 'a phone number', pattern: /(?:\+|00)92[\s-]?0?3\d{2}[\s-]?\d{7}\b|\b0?3\d{2}[\s-]?\d{7}\b|\b0\d{2,3}-\d{6,8}\b|\+\d{1,3}[\s-]?\d[\d\s-]{7,12}\d\b/ },
  { label: 'an ID number', pattern: /\b\d{5}-\d{7}-\d\b|\b\d{13}\b|\breg(?:istration)?\.?\s*(?:no\.?|number|#)?\s*[:-]?\s*\d{5,8}\b|\b[A-Za-z]{2,6}-\d{2}-\d{2,4}\b/i },
  {
    label: 'a title followed by a name',
    pattern: /\b(?:[Dd]r|[Pp]rof(?:essor)?|[Ss]ir|[Mm]a['’]?am|[Mm]adam|[Mm]rs|[Mm]r|[Mm]s|[Mm]iss|[Ee]ngr)\.?\s+[A-Z][a-z'’-]+/
  }
]

export function findPersonalDetails(text) {
  return DETAIL_CHECKS.filter((check) => check.pattern.test(text)).map((check) => check.label)
}