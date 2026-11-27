import { useState } from 'react'
import { CircleAlert, Info, LoaderCircle, Users } from 'lucide-react'
import { api } from '../lib/api.js'
import { ROLE_RANK } from '../lib/gates.js'
import { ROLE_DESCRIPTIONS, ROLE_STYLES } from '../lib/roles.js'
import { useToast } from './Toast.jsx'
import Modal from './Modal.jsx'
import RoleBadge from './RoleBadge.jsx'

const NOTE_MAX = 200

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-wait disabled:opacity-70'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

// Change the role of one account. The server does the work in one transaction and writes the audit row.
// user.change.roles is the list of roles the server allows for this account.
//   onDone(data)   the change worked
//   onStale()      the account changed in the meantime (or is gone), so the list must refresh
export default function ChangeRoleModal({ user, onClose, onDone, onStale }) {
  const toast = useToast()
  const [role, setRole] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const demoting = role !== '' && ROLE_RANK[role] < ROLE_RANK[user.role]

  const submit = async () => {
    if (submitting) return

    if (!role) {
      setError('Choose the new role.')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      const body = { role }
      if (note.trim()) body.note = note.trim()

      const data = await api(`/staff/users/${user.id}`, { method: 'PATCH', body })

      onDone(data)
      onClose()
    } catch (err) {
      setSubmitting(false)

      if (err.code === 'SAME_ROLE' || err.code === 'NOT_FOUND') {
        toast(err.message, 'info')
        onStale()
        onClose()
        return
      }

      // A 401 opens the login window by itself
      setError(err.message)
    }
  }

  return (
    <Modal titleId="change-role-title" title="Change role" icon={Users} size="lg" onClose={onClose}>
      <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
        <span className="min-w-0 wrap-break-word font-semibold text-ink-teal">{user.email}</span>
        is now
        <RoleBadge role={user.role} />
      </p>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink-teal">New role</legend>

        <div className="mt-2 space-y-2">
          {user.change.roles.map((value, index) => {
            const style = ROLE_STYLES[value]
            const Icon = style.icon

            return (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-deep-teal ${
                  role === value ? 'border-deep-teal bg-mist' : 'border-[#e7e1d3] bg-white hover:border-deep-teal'
                }`}
              >
                <input
                  type="radio"
                  name="new-role"
                  value={value}
                  checked={role === value}
                  onChange={() => {
                    setRole(value)
                    setError('')
                  }}
                  data-autofocus={index === 0 ? '' : undefined}
                  className="mt-1 h-4 w-4 shrink-0 accent-deep-teal"
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-teal">
                    <Icon size={15} aria-hidden="true" style={{ color: style.color }} />
                    {style.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-text-muted">{ROLE_DESCRIPTIONS[value]}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {role === 'admin' && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-vanilla p-3 text-xs text-text-main">
          <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
          Admins can change roles and read the whole audit log. Give this role only to people who need it.
        </p>
      )}

      {demoting && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-vanilla p-3 text-xs text-text-main">
          <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
          They lose access to the staff pages at once. Their posts stay anonymous and are not affected.
        </p>
      )}

      <div className="mt-4">
        <label htmlFor="role-note" className="text-sm font-semibold text-ink-teal">
          Note <span className="font-normal text-text-muted">(optional, goes into the audit log)</span>
        </label>
        <textarea
          id="role-note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value)
            setError('')
          }}
          maxLength={NOTE_MAX}
          rows={2}
          placeholder="Why is the role changing?"
          className="mt-2 w-full resize-y rounded-xl border border-[#e7e1d3] bg-white p-3 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
        />
        <p className="mt-1 text-right text-xs text-text-muted">
          {note.length} / {NOTE_MAX}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[#a84300]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={submitting} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={submitting} className={primaryButton}>
          {submitting && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
          {submitting ? 'Saving...' : 'Change role'}
        </button>
      </div>
    </Modal>
  )
}