// ONE list of gated actions (plan Section 2.4).
// Adding a new locked feature later is one line in GATED_ACTIONS.
// The server always enforces the same rules. The lock icon is only a convenience.

export const ROLE_RANK = { guest: 0, student: 1, moderator: 2, admin: 3 }

export const ROLE_LABELS = {
  guest: 'Guest (view only)',
  student: 'Student',
  moderator: 'Moderator',
  admin: 'Admin'
}

export const GATED_ACTIONS = {
  // Student actions
  post_feedback: { label: 'Post feedback', minRole: 'student' },
  my_posts: { label: 'View my posts', minRole: 'student' },
  my_activity: { label: 'View my activity', minRole: 'student' },
  me_too: { label: 'Me too', minRole: 'student' },
  report_post: { label: 'Report a post', minRole: 'student' },
  vote_poll: { label: 'Vote in a poll', minRole: 'student' },
  notifications: { label: 'View notifications', minRole: 'student' },

  // Staff actions
  create_poll: { label: 'Create a poll', minRole: 'moderator' },
  staff_moderation: { label: 'Open the moderation queue', minRole: 'moderator' },
  staff_polls: { label: 'Manage polls', minRole: 'moderator' },

  // Admin actions
  staff_analytics: { label: 'Open analytics', minRole: 'admin' },
  staff_users: { label: 'Manage users and roles', minRole: 'admin' },
  staff_audit: { label: 'View the audit log', minRole: 'admin' },
  manage_issue: { label: 'Manage an issue', minRole: 'admin' },
  review_duplicates: { label: 'Review duplicate issues', minRole: 'moderator' }
  
}

const DENIED_MESSAGES = {
  moderator: 'Only moderators and admins can do this.',
  admin: 'Only admins can do this.'
}

/**
 * Returns one of:
 *   'ok'        the person can do it (or the action is not gated)
 *   'login'     nobody is signed in: open the gate modal
 *   'guest'     a guest tried a student action: show the view-only screen
 *   'forbidden' signed in, but the role is too low: show a toast
 */
export function gateStatus(user, actionKey) {
  const rule = GATED_ACTIONS[actionKey]

  if (!rule) return 'ok'
  if (!user) return 'login'
  if (ROLE_RANK[user.role] >= ROLE_RANK[rule.minRole]) return 'ok'
  if (rule.minRole === 'student') return 'guest'
  return 'forbidden'
}

export function deniedMessage(actionKey) {
  const rule = GATED_ACTIONS[actionKey]
  return rule && DENIED_MESSAGES[rule.minRole] ? DENIED_MESSAGES[rule.minRole] : 'You cannot do this.'
}