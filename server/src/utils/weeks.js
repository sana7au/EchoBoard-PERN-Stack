// Date helpers for the analytics, the heatmap and the exports.
// Everything works in the server's own time zone, which is also the time zone of the database session
// (see db/sequelize.js), so a "week" means the same thing in the database and here.
// Weeks start on Monday.

const pad = (number) => String(number).padStart(2, '0')

// 2026-11-21 (the local calendar day of a Date)
export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 2026-11-21 14:05
export function timeKey(date) {
  return `${dayKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// "2026-11-21" as the start of that day
export function startOfDay(text) {
  const [year, month, day] = text.split('-').map(Number)
  return new Date(year, month - 1, day)
}

// The Monday (00:00) of the week that holds the given moment
export function mondayOf(value) {
  const date = new Date(value)
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))

  return monday
}

// "2026-11-16" for any moment inside that week
export function weekKeyOf(value) {
  return dayKey(mondayOf(value))
}

// The Monday keys of every week from the week of fromText to the week of toText (both "YYYY-MM-DD")
export function weekKeysBetween(fromText, toText) {
  const keys = []
  const last = mondayOf(startOfDay(toText)).getTime()
  let current = mondayOf(startOfDay(fromText))

  while (current.getTime() <= last) {
    keys.push(dayKey(current))
    current = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 7)
  }

  return keys
}

// The day after the given "YYYY-MM-DD" day, as a start of day (the end of a "to" date, exclusive)
export function dayAfter(text) {
  const start = startOfDay(text)
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
}

// Whole days between two "YYYY-MM-DD" days
export function daysBetween(fromText, toText) {
  return Math.round((startOfDay(toText).getTime() - startOfDay(fromText).getTime()) / 86400000)
}

// The default range of the trend and the heatmap: the last 12 weeks including this one (to - 77 days)
export function defaultRange(fromText, toText) {
  const toDay = toText || dayKey(new Date())

  if (fromText) return { fromDay: fromText, toDay }

  const start = startOfDay(toDay)
  start.setDate(start.getDate() - 77)

  return { fromDay: dayKey(start), toDay }
}