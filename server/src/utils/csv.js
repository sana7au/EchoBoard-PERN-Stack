// CSV writing for the export (H35, FR19). Pure functions: no database, no network.
//
// Made to open cleanly in Excel:
//   - a UTF-8 byte order mark at the start, so Urdu and other non-English text is read correctly
//   - CRLF between rows, and every text cell in quotes (with " doubled), so commas and line breaks are safe
//   - numbers are written bare, with a dot as the decimal separator
//   - a text cell that starts with = + - or @ gets a leading apostrophe, so a spreadsheet can never run it
//     as a formula (CSV injection). Feedback is written by students, so this matters.

const BOM = '\uFEFF'
const EOL = '\r\n'

// Excel and other spreadsheets read a cell that starts with one of these (after any spaces) as a formula
const FORMULA_START = /^\s*[=+\-@]/

export function textCell(value) {
  if (value === null || value === undefined) return '""'

  let text = String(value)
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')

  if (FORMULA_START.test(text)) text = `'${text}`

  return `"${text.replace(/"/g, '""')}"`
}

export function numberCell(value) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

/**
 * columns: [{ header, key, type: 'text' | 'number' }]
 * rows:    [{ [key]: value }]
 * Returns the whole file as one string (BOM, header row, data rows, a final line break).
 */
export function toCsv(columns, rows) {
  const lines = [columns.map((column) => textCell(column.header)).join(',')]

  for (const row of rows) {
    lines.push(
      columns
        .map((column) => (column.type === 'number' ? numberCell(row[column.key]) : textCell(row[column.key])))
        .join(',')
    )
  }

  return BOM + lines.join(EOL) + EOL
}