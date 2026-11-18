// The values match REPORT_REASONS on the server (routes/posts.js).
export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or advertising', hint: 'Not real feedback, or selling something' },
  { value: 'hate', label: 'Hate speech or harassment', hint: 'Attacks a person or a group' },
  { value: 'personal_info', label: 'Shows personal information', hint: 'A name, number, email or similar' },
  { value: 'false_info', label: 'False or misleading', hint: 'Claims that are not true' },
  { value: 'off_topic', label: 'Not about campus', hint: 'Has nothing to do with university life' },
  { value: 'other', label: 'Something else', hint: 'Tell us a little more below' }
]

export const REPORT_DETAILS_MAX = 300