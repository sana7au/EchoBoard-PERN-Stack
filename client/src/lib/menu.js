import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarClock,
  Clock,
  Info,
  ListChecks,
  LocateFixed,
  MapPin,
  MessageSquareText,
  Pencil,
  Plus,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  ThumbsUp,
  TrendingUp,
  User,
  Users,
  Vote,
  Wrench
} from 'lucide-react'

import { gateStatus } from './gates.js'

// base: used to mark the current page with the teal underline
// gate:  key from lib/gates.js (leave out for open items)
export const MENUS = [
  {
    id: 'feedback',
    label: 'Feedback',
    base: '/feedback',
    items: [
      { title: 'Browse feedback', description: 'The full feed of campus feedback', path: '/feedback', icon: MessageSquareText },
      { title: 'Most supported this week', description: 'What students are backing right now', path: '/feedback/top', icon: TrendingUp },
      { title: 'Post feedback', description: 'Share your view without your name', path: '/feedback/new', icon: Pencil, gate: 'post_feedback' },
      { title: 'My posts', description: 'Your posts and the edit countdown', path: '/feedback/mine', icon: User, gate: 'my_posts' }
    ]
  },
  {
    id: 'polls',
    label: 'Polls',
    base: '/polls',
    items: [
      { title: 'Active polls', description: 'Vote and watch results move live', path: '/polls', icon: Vote },
      { title: 'Upcoming polls', description: 'What opens soon', path: '/polls/upcoming', icon: CalendarClock },
      { title: 'Completed results', description: 'Final results of closed polls', path: '/polls/completed', icon: BadgeCheck },
      { title: 'Create a poll', description: 'Staff only: ask the campus a question', path: '/polls/new', icon: Plus, gate: 'create_poll' }
    ]
  },
  {
    id: 'map',
    label: 'Campus Map',
    base: '/map',
    items: [
      { title: 'Issue map', description: 'Building pins with counts and sentiment', path: '/map', icon: MapPin },
      { title: 'Building list', description: 'Every building and its issue count', path: '/map/buildings', icon: Building2 },
      { title: 'Issues near me', description: 'Open issues around you, only if you allow it', path: '/map/near-me', icon: LocateFixed }
    ]
  },
  {
    id: 'issues',
    label: 'Issues',
    base: '/issues',
    items: [
      { title: 'All issues', description: 'Grouped complaints in one place', path: '/issues', icon: ListChecks },
      { title: 'In progress', description: 'Issues the university is working on', path: '/issues/in-progress', icon: Clock },
      { title: 'Wall of fixes', description: 'Issues that have been resolved', path: '/issues/fixes', icon: Wrench },
      { title: 'Most supported', description: 'Issues with the most me-toos', path: '/issues/top', icon: ThumbsUp }
    ]
  },
  {
    id: 'about',
    label: 'About',
    base: '/about',
    items: [
      { title: 'How it works', description: 'From feedback to visible resolution', path: '/about', icon: Info },
      { title: 'Privacy and anonymity', description: 'How your identity stays hidden', path: '/about/privacy', icon: ShieldCheck },
      { title: 'FAQ', description: 'Common questions answered', path: '/about/faq', icon: BookOpen },
      { title: 'Back to the opening page', description: 'Replay the EchoBoard story', path: '/', icon: ArrowLeft }
    ]
  }
]

// Rendered only for moderators and admins (the menu is not rendered for anyone else)
export const STAFF_MENU = {
  id: 'staff',
  label: 'Staff Console',
  base: '/staff',
  items: [
    { title: 'Moderation queue', description: 'Review held and reported posts', path: '/staff/moderation', icon: ShieldAlert, gate: 'staff_moderation' },
    { title: 'Analytics and heatmap', description: 'Sentiment by department and week', path: '/staff/analytics', icon: Activity, gate: 'staff_analytics' },
    { title: 'Manage polls', description: 'Review and close campus polls', path: '/staff/polls', icon: SlidersHorizontal, gate: 'staff_polls' },
    { title: 'Users and roles', description: 'Promote moderators and admins', path: '/staff/users', icon: Users, gate: 'staff_users' },
    { title: 'Audit log', description: 'Every staff action on record', path: '/staff/audit', icon: ScrollText, gate: 'staff_audit' }
  ]
}

export function getMenus(user) {
  if (!user) return MENUS.filter((menu) => menu.id === 'about')

  const isStaff = user.role === 'moderator' || user.role === 'admin'
  const menus = isStaff ? [...MENUS, STAFF_MENU] : MENUS

  return menus
    .map((menu) => ({ ...menu, items: menu.items.filter((item) => !item.gate || gateStatus(user, item.gate) === 'ok') }))
    .filter((menu) => menu.items.length > 0)
}

// Pages from the avatar menu (not part of the hover menus)
const EXTRA_PAGES = [
  { title: 'My activity', description: 'Your posts, me-toos and votes in one place.', path: '/me/activity' },
  { title: 'Notifications', description: 'Updates on issues you support.', path: '/notifications' }
]

// Every page that gets a placeholder route until its real hour (the opening page is excluded)
export const ALL_PAGES = [...MENUS, STAFF_MENU]
  .flatMap((menu) => menu.items)
  .concat(EXTRA_PAGES)
  .filter((page) => page.path !== '/')