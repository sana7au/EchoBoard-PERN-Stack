import { Eye, GraduationCap, KeyRound, ShieldCheck } from 'lucide-react'

// Roles are always an icon plus a word, never color alone. The colors are the colorblind-safe palette of the plan.
export const ROLE_STYLES = {
  guest: { label: 'Guest', icon: Eye, color: '#8C8573', text: '#5f594b', tint: '#f1efe9' },
  student: { label: 'Student', icon: GraduationCap, color: '#0072B2', text: '#005a8c', tint: '#e6f1f8' },
  moderator: { label: 'Moderator', icon: ShieldCheck, color: '#E69F00', text: '#7a5200', tint: '#fdf3dc' },
  admin: { label: 'Admin', icon: KeyRound, color: '#0F766E', text: '#134e4a', tint: '#e6f6f4' }
}

// What each role can do (plan Section 2.5)
export const ROLE_DESCRIPTIONS = {
  student: 'Can post feedback, say me too, report, vote and follow issues.',
  moderator:
    'Student actions plus the moderation queue, banning pseudonyms, creating polls, and merging or splitting issues.',
  admin:
    'Everything above plus official responses, status changes, analytics, exports, roles and the audit log.'
}

export const ROLE_VALUES = ['student', 'moderator', 'admin', 'guest']

// The filter chips of the users page
export const ROLE_FILTERS = [
  { value: '', label: 'All users' },
  { value: 'student', label: 'Students' },
  { value: 'moderator', label: 'Moderators' },
  { value: 'admin', label: 'Admins' },
  { value: 'guest', label: 'Guests' }
]