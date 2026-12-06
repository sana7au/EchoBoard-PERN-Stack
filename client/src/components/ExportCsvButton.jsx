import { useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import { downloadCsv } from '../lib/exportCsv.js'
import { useToast } from './Toast.jsx'

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

// The Export CSV button. It downloads the posts that match the current analytics filters.
// A toast says how many posts are in the file and how many were left out (groups under the minimum size).
export default function ExportCsvButton({ filters, format = 'csv' }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (busy) return

    setBusy(true)

    try {
      const result = await downloadCsv(filters, format)

      let message =
        result.rows === 0
          ? `Saved ${result.filename}, but no post matched the filters`
          : `Saved ${result.filename} with ${plural(result.rows, 'post')}.`

      if (result.hidden > 0) {
        message += ` ${plural(result.hidden, 'post')} left out: their department and week have fewer than ${result.minGroupSize} posts.`
      }

      if (result.truncated) {
        message += ` Only the newest ${result.limit} are included. Narrow the dates to get the rest.`
      }

      toast(message, result.rows === 0 || result.hidden > 0 || result.truncated ? 'info' : 'success')
    } catch (error) {
      // A 401 opens the login window by itself
      if (error.status !== 401) toast(error.message || 'Could not export the file.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-5 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70"
    >
      {busy ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Download size={16} aria-hidden="true" />}
      {busy ? 'Exporting...' : `Export ${format.toUpperCase()}`}
    </button>
  )
}