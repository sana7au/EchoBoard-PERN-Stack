export const ROLE_RANK = { guest: 0, student: 1, moderator: 2, admin: 3 }

export const ROLE_LABELS = {
  guest: 'Guest (view only)',
  student: 'Student',
  moderator: 'Moderator',
  admin: 'Admin'
}

const STUDENT = ['student']
const STAFF = ['moderator', 'admin']
const ADMIN = ['admin']

export const GATED_ACTIONS = {
  post_feedback: { label: 'Post feedback', roles: STUDENT },
  my_posts: { label: 'View my posts', roles: STUDENT },
  my_activity: { label: 'View my activity', roles: STUDENT },
  me_too: { label: 'Me too', roles: STUDENT },
  report_post: { label: 'Report a post', roles: STUDENT },
  vote_poll: { label: 'Vote in a poll', roles: STUDENT },
  notifications: { label: 'View notifications', roles: STUDENT },

  create_poll: { label: 'Create a poll', roles: STAFF },
  staff_moderation: { label: 'Open the moderation queue', roles: STAFF },
  staff_polls: { label: 'Manage polls', roles: STAFF },
  review_duplicates: { label: 'Review duplicate issues', roles: STAFF },

  staff_analytics: { label: 'Open analytics', roles: ADMIN },
  staff_users: { label: 'Manage users and roles', roles: ADMIN },
  staff_audit: { label: 'View the audit log', roles: ADMIN },
  manage_issue: { label: 'Manage an issue', roles: ADMIN }
}

export function gateStatus(user, actionKey) {
  const rule = GATED_ACTIONS[actionKey]
  if (!rule) return 'ok'
  if (!user) return 'login'
  if (rule.roles.includes(user.role)) return 'ok'
  if (user.role === 'guest' && rule.roles.includes('student')) return 'guest'
  return 'forbidden'
}

export function deniedMessage(actionKey) {
  const rule = GATED_ACTIONS[actionKey]
  if (!rule) return 'You cannot do this.'
  if (rule.roles.includes('student')) return 'Only students can do this.'
  if (rule.roles.includes('moderator')) return 'Only moderators and admins can do this.'
  return 'Only admins can do this.'
}