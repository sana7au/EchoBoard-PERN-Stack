import { useMemo, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Ban,
  BookOpen,
  ChevronDown,
  CircleCheck,
  Info,
  KeyRound,
  Layers,
  ListChecks,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageSquareText,
  Minus,
  Search,
  SearchX,
  ShieldCheck,
  VenetianMask,
  Vote,
  X
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'

// ---------------------------------------------------------------
// Shared pieces of the three About pages
// ---------------------------------------------------------------
const SUB_PAGES = [
  { to: '/about', label: 'How it works', end: true },
  { to: '/about/privacy', label: 'Privacy and anonymity', end: false },
  { to: '/about/faq', label: 'FAQ', end: false }
]

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const tileLink =
  'group lp-card flex h-full flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal'

const th = 'border-b border-[#e7e1d3] bg-mist px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-teal'
const td = 'border-b border-[#efe9db] px-3 py-3 align-top text-sm text-text-main'

function AboutShell({ icon: Icon, title, intro, children }) {
  const navigate = useNavigate()
  const { requireAction } = useAuth()

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <header>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-deep-teal">
          <Icon size={16} aria-hidden="true" />
          About EchoBoard
        </p>
        <h1 className="mt-2 font-heading text-3xl font-bold text-ink-teal sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-text-muted">{intro}</p>
      </header>

      <nav aria-label="About pages" className="mt-6 flex flex-wrap gap-2">
        {SUB_PAGES.map((page) => (
          <NavLink
            key={page.to}
            to={page.to}
            end={page.end}
            className={({ isActive }) =>
              `rounded-full border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                isActive
                  ? 'border-deep-teal bg-deep-teal text-white'
                  : 'border-[#e7e1d3] bg-white text-text-main hover:border-deep-teal hover:bg-mist'
              }`
            }
          >
            {page.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-8 space-y-12">{children}</div>

      <section
        aria-labelledby="about-cta"
        className="mt-14 rounded-3xl border border-[#e7e1d3] bg-vanilla p-6 text-center sm:p-10"
      >
        <h2 id="about-cta" className="font-heading text-2xl font-bold text-ink-teal">
          Every issue deserves attention. Every voice deserves to be heard.
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-text-main">
          Look at what students are reporting, or add your own voice. Nobody can see who wrote it.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => requireAction('post_feedback', () => navigate('/feedback/new'))}
            className={primaryButton}
          >
            <MessageSquareText size={16} aria-hidden="true" />
            Post feedback
          </button>
          <Link to="/issues" className={secondaryButton}>
            <ListChecks size={16} aria-hidden="true" />
            Browse issues
          </Link>
          <Link to="/" className={secondaryButton}>
            Replay the story
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  )
}

function Section({ id, title, intro, children }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="font-heading text-2xl font-bold text-ink-teal">
        {title}
      </h2>
      {intro && <p className="mt-1 max-w-2xl text-sm text-text-muted">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

// ---------------------------------------------------------------
// 1. How it works
// ---------------------------------------------------------------
const CYCLE = [
  {
    icon: MessageSquareText,
    title: 'Speak',
    text: 'A student posts feedback about a course, facility, event or faculty. Choose a target such as CS-332 or Library, give a rating from 1 to 5 and write up to 1000 characters. Personal details are masked before saving, and you can edit or delete the post for 10 minutes.'
  },
  {
    icon: Layers,
    title: 'Group',
    text: 'After a post is published, EchoBoard looks for similar complaints about the same building or target from the last 30 days. Matching posts join one issue that shows its report count, average sentiment, first report date and trend.'
  },
  {
    icon: Megaphone,
    title: 'Act',
    text: 'Admins move an issue through Open, Acknowledged, In progress and Resolved, and can post an official response. Everyone who said me too, or whose post is part of the issue, gets a notification.'
  },
  {
    icon: CircleCheck,
    title: 'Verify',
    text: 'Every step is written into a public timeline with the response time and the resolution time. Fixed issues move to the Wall of fixes, so students can see what really changed.'
  }
]

const ACCESS = {
  yes: { label: 'Yes', icon: CircleCheck, color: '#00694d' },
  locked: { label: 'Locked', icon: Lock, color: '#7a5200' },
  no: { label: 'No', icon: Minus, color: '#5f594b' }
}

// Visitor and guest are the same column: they can look, but every action is locked or not offered
const ACCESS_ROWS = [
  ['Browse feedback, polls, the map and issues', 'yes', 'yes', 'yes', 'yes'],
  ['Post feedback, edit or delete your own post for 10 minutes', 'locked', 'yes', 'yes', 'yes'],
  ['Say me too and report a post', 'locked', 'yes', 'yes', 'yes'],
  ['Vote in a poll', 'locked', 'yes', 'yes', 'yes'],
  ['Create a poll', 'no', 'no', 'yes', 'yes'],
  ['Moderation queue: approve, reject, ban a pseudonym', 'no', 'no', 'yes', 'yes'],
  ['Merge or split issues', 'no', 'no', 'yes', 'yes'],
  ['Change issue status and post an official response', 'no', 'no', 'no', 'yes'],
  ['Analytics, heatmap and CSV export', 'no', 'no', 'no', 'yes'],
  ['Manage roles and read the audit log', 'no', 'no', 'no', 'yes']
]

function AccessCell({ value }) {
  const item = ACCESS[value]
  const Icon = item.icon

  return (
    <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: item.color }}>
      <Icon size={15} aria-hidden="true" />
      {item.label}
    </span>
  )
}

const EMAIL_EXAMPLES = [
  ['sana@students.au.edu.pk', 'Student', 'The domain ends in .edu.pk.'],
  ['ali@mit.edu', 'Student', 'The domain ends in .edu.'],
  ['sara@gmail.com', 'Guest', 'Not a university email, so the account is view only.'],
  ['fake@edu.example.com', 'Guest', 'The word edu is in the domain, but not at the end of it.']
]

const SIGN_IN_STEPS = [
  {
    title: 'Type your email',
    text: 'A live hint appears as you type: university email detected (student account) or non-university email (guest account, view only).'
  },
  {
    title: 'Enter the 6 digit code',
    text: 'The code proves you own the mailbox. It lasts 10 minutes, allows 5 tries, and a new one can be requested after 60 seconds.'
  },
  {
    title: 'Your action continues',
    text: 'If you pressed Post feedback, Vote or Me too, it carries on right after you sign in. No need to click again.'
  },
  {
    title: 'Guests can upgrade any time',
    text: 'Choose Verify university email in the profile menu. The same account becomes a student account after the code.'
  }
]

const FEATURES = [
  { to: '/feedback', icon: MessageSquareText, title: 'Feedback', text: 'Read what students are saying, filter it, and say me too.' },
  { to: '/polls', icon: Vote, title: 'Polls', text: 'Quick campus polls. One vote each, and nobody sees who voted for what.' },
  { to: '/map', icon: MapPin, title: 'Campus map', text: 'See which buildings have the most problems and how serious they are.' },
  { to: '/issues', icon: ListChecks, title: 'Issues', text: 'Follow grouped complaints from the first report to the fix.' }
]

export function HowItWorks() {
  return (
    <AboutShell
      icon={Info}
      title="How EchoBoard works"
      intro="Student feedback becomes a collective issue, the university acts on it, and the fix is visible to everyone. Every page repeats that one cycle."
    >
      <Section
        id="how-cycle"
        title="From a voice to a fix"
        intro="Four steps, in this order. Each one is visible on the site."
      >
        <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {CYCLE.map((step, index) => {
            const Icon = step.icon

            return (
              <li key={step.title} className="lp-card feed-card feed-card-in p-5" style={{ '--i': index }}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist text-deep-teal">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Step {index + 1}</p>
                </div>
                <h3 className="mt-3 font-heading text-xl font-bold text-ink-teal">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-main">{step.text}</p>
              </li>
            )
          })}
        </ol>
      </Section>

      <Section
        id="how-signin"
        title="Getting in"
        intro="Anyone can look around. A verified university email unlocks posting, me too, reporting and voting."
      >
        <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {SIGN_IN_STEPS.map((step, index) => (
            <li key={step.title} className="lp-card p-5">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-deep-teal text-sm font-bold text-white"
              >
                {index + 1}
              </span>
              <h3 className="mt-3 font-heading text-lg font-bold text-ink-teal">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-text-main">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="lp-card mt-5 overflow-x-auto">
          <table className="w-full min-w-xl border-collapse">
            <caption className="px-4 pb-2 pt-4 text-left text-sm font-semibold text-ink-teal">
              Which emails become a student account
            </caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Email
                </th>
                <th scope="col" className={th}>
                  Account
                </th>
                <th scope="col" className={th}>
                  Why
                </th>
              </tr>
            </thead>
            <tbody>
              {EMAIL_EXAMPLES.map(([email, account, why]) => (
                <tr key={email}>
                  <th scope="row" className={`${td} text-left font-semibold text-ink-teal`}>
                    {email}
                  </th>
                  <td className={`${td} font-semibold`}>{account}</td>
                  <td className={td}>{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-text-muted">
          The email format only decides which account you get. The 6 digit code is what proves the mailbox is yours.
        </p>
      </Section>

      <Section
        id="how-roles"
        title="Who can do what"
        intro="Locked buttons show a small lock. Click one and a sign-in window opens on top of the same page. The server enforces every rule, the lock is only a convenience."
      >
        <div className="lp-card overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse">
            <caption className="sr-only">What each kind of person can do on EchoBoard</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Action
                </th>
                <th scope="col" className={th}>
                  Visitor or guest
                </th>
                <th scope="col" className={th}>
                  Student
                </th>
                <th scope="col" className={th}>
                  Moderator
                </th>
                <th scope="col" className={th}>
                  Admin
                </th>
              </tr>
            </thead>
            <tbody>
              {ACCESS_ROWS.map(([action, ...values]) => (
                <tr key={action}>
                  <th scope="row" className={`${td} text-left font-medium`}>
                    {action}
                  </th>
                  {values.map((value, index) => (
                    <td key={index} className={td}>
                      <AccessCell value={value} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-text-muted">
          Staff roles are never self-service. Only an admin can make someone a moderator or an admin.
        </p>
      </Section>

      <Section id="how-explore" title="Where to look" intro="Four places in the top menu, one connected story.">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon

            return (
              <li key={feature.to}>
                <Link to={feature.to} className={tileLink}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mist text-deep-teal">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="mt-3 font-heading text-lg font-bold text-ink-teal">{feature.title}</span>
                  <span className="mt-1 text-sm text-text-muted">{feature.text}</span>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-deep-teal">
                    Open
                    <ArrowRight size={15} aria-hidden="true" className="transition group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </Section>
    </AboutShell>
  )
}

// ---------------------------------------------------------------
// 2. Privacy and anonymity
// ---------------------------------------------------------------
const PROMISES = [
  {
    icon: Mail,
    title: 'Your email only proves you are a student',
    text: 'The university email is used once, to verify your account. It is never shown with a post.'
  },
  {
    icon: Lock,
    title: 'Your post is stored under a one-way code',
    text: 'The code cannot be turned back into your name, your email or your account.'
  },
  {
    icon: VenetianMask,
    title: 'Staff cannot see who wrote what',
    text: 'No screen and no API returns the code. Moderators and admins see the text, never the author.'
  }
]

const STORED = [
  'The category and the target, for example Facility and Library',
  'Your rating and your text, after personal details were masked',
  'The sentiment label and score',
  'A building, floor and room, if you chose them',
  'The time of the post',
  'One one-way author code, used to limit spam and to ban abuse'
]

const NEVER_STORED = [
  'Your name',
  'Your email address or your user id',
  'Your IP address',
  'Coordinates or the location of your device',
  'Any link from the post back to your account'
]

const CODES = [
  {
    name: 'Author code',
    where: 'Posts, reports and bans',
    why: 'Lets the system allow 5 posts per hour, refuse a copy of a post you just wrote, and ban an abusive pseudonym without knowing the person.'
  },
  {
    name: 'Activity code',
    where: 'Me too votes and notifications',
    why: 'Lets the bell tell supporters about an issue. It is different from the author code, so a me too can never be matched to a post.'
  },
  {
    name: 'Poll code',
    where: 'Poll votes',
    why: 'A different code for every poll, so one person’s votes cannot be tracked from one poll to the next. A unique rule still blocks a second vote.'
  }
]

const MASKED = [
  'Email addresses and web links',
  'Phone numbers (+92 and 03xx formats)',
  'CNIC style numbers',
  'Registration numbers',
  'A title followed by a name, such as Dr., Prof., Sir or Mam'
]

const STAFF_RULES = [
  { icon: ShieldCheck, text: 'Moderators see the masked text and the report reason. They never see an author code.' },
  { icon: ShieldCheck, text: 'A ban blocks a pseudonym from posting, saying me too and voting, without revealing the person.' },
  { icon: ShieldCheck, text: 'The audit log records which staff member did what to which post or issue. It never records the author.' },
  { icon: ShieldCheck, text: 'CSV exports and reports contain no author, user id, hash or email column.' }
]

export function Privacy() {
  return (
    <AboutShell
      icon={ShieldCheck}
      title="Privacy and anonymity"
      intro="Verified, never exposed. Here is exactly what EchoBoard stores, what it never stores, and where the honest limits are."
    >
      <Section id="priv-promises" title="Three promises">
        <ul className="grid gap-4 md:grid-cols-3">
          {PROMISES.map((promise, index) => {
            const Icon = promise.icon

            return (
              <li key={promise.title} className="lp-card feed-card feed-card-in p-5" style={{ '--i': index }}>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-mist text-deep-teal">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-3 font-heading text-lg font-bold leading-snug text-ink-teal">{promise.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-main">{promise.text}</p>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section id="priv-data" title="What is stored with a post" intro="A post is a row of text and numbers. It holds no account.">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="lp-card p-5">
            <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-ink-teal">
              <CircleCheck size={18} aria-hidden="true" style={{ color: '#00694d' }} />
              Stored with a post
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-text-main">
              {STORED.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CircleCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: '#00694d' }} />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-card p-5">
            <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-ink-teal">
              <Ban size={18} aria-hidden="true" style={{ color: '#a84300' }} />
              Never stored with a post
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-text-main">
              {NEVER_STORED.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <X size={15} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: '#a84300' }} />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-text-muted">
              Login attempts are counted per IP address in the memory of the server to stop guessing. That count is never
              written to the database and never attached to feedback.
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="priv-codes"
        title="Three different one-way codes"
        intro="Each code is made with a secret key that lives only on the server. They are kept apart on purpose, so activity in one place cannot be linked to another."
      >
        <div className="lp-card overflow-x-auto">
          <table className="w-full min-w-2xl border-collapse">
            <caption className="sr-only">The three one-way codes and what each one is for</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Code
                </th>
                <th scope="col" className={th}>
                  Stored with
                </th>
                <th scope="col" className={th}>
                  Why it exists
                </th>
              </tr>
            </thead>
            <tbody>
              {CODES.map((code) => (
                <tr key={code.name}>
                  <th scope="row" className={`${td} text-left font-semibold text-ink-teal`}>
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound size={15} aria-hidden="true" className="text-deep-teal" />
                      {code.name}
                    </span>
                  </th>
                  <td className={td}>{code.where}</td>
                  <td className={td}>{code.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="priv-staff" title="What staff can and cannot see">
        <ul className="grid gap-3 md:grid-cols-2">
          {STAFF_RULES.map((rule) => {
            const Icon = rule.icon

            return (
              <li key={rule.text} className="lp-card flex items-start gap-3 p-4 text-sm text-text-main">
                <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
                {rule.text}
              </li>
            )
          })}
        </ul>
      </Section>

      <Section id="priv-masking" title="Personal details are masked before saving">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="lp-card p-5">
            <p className="text-sm text-text-main">
              Before a post is saved, these are replaced with <span className="font-semibold">[hidden]</span>:
            </p>
            <ul className="mt-3 space-y-2 text-sm text-text-main">
              {MASKED.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CircleCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#e7e1d3] bg-vanilla p-5">
            <p className="font-heading text-lg font-bold text-ink-teal">Masking has limits</p>
            <p className="mt-2 text-sm leading-relaxed text-text-main">
              Pattern masking cannot catch every name. To talk about a teacher, choose the Faculty category and a course
              target such as CS-332, instead of typing the name in your text.
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="priv-small"
        title="Small groups stay hidden"
        intro="A number about three people can point at those three people, so small groups are never shown."
      >
        <ul className="grid gap-3 md:grid-cols-3">
          {[
            'The sentiment heatmap hides any cell with fewer than 5 posts. It shows n<5 instead of a color.',
            'A poll can be split by department only when that department has at least 5 voters.',
            'The average mood of the week is hidden when fewer than 5 posts were written.'
          ].map((text) => (
            <li key={text} className="lp-card p-4 text-sm text-text-main">
              {text}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-text-muted">
          A poll that hides its results until it closes sends no numbers at all, so they cannot be read from the API.
        </p>
      </Section>

      <Section id="priv-location" title="Location stays at building level">
        <div className="lp-card p-5 text-sm leading-relaxed text-text-main">
          <p>
            When you place a post on the map, EchoBoard snaps it to a building. Only the building, and the floor and room if
            you add them, are saved. No latitude or longitude is stored with a post.
          </p>
          <p className="mt-2">
            Issues near me only works after you press the button and allow location in your browser. The distance is worked
            out inside your browser, so your position never leaves your device and is never saved.
          </p>
        </div>
      </Section>

      <Section id="priv-limits" title="The honest limits">
        <div className="rounded-2xl border border-[#e7e1d3] bg-vanilla p-5 sm:p-6">
          <ul className="space-y-3 text-sm leading-relaxed text-text-main">
            <li className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              Your account exists, because your university email has to be verified. Anonymity here means other students
              and staff cannot see who wrote a post. It is not protection from someone with full control of the server.
            </li>
            <li className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              Anyone who holds both the secret key and the users table could recompute the codes. That is why the key lives
              only in the environment file of the server, never in the database and never in Git.
            </li>
            <li className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              All of your posts share one author code, so repeated abuse can be stopped. No screen and no API shows that code.
            </li>
            <li className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              Passwords are stored hashed and a login session lasts 2 hours.
            </li>
            <li className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              Account deletion is planned, but it is not in the app yet. It is designed to remove your account, your
              verification codes and your notifications, while your posts stay and remain anonymous because they never held a
              link to your account.
            </li>
          </ul>
        </div>
      </Section>
    </AboutShell>
  )
}

// ---------------------------------------------------------------
// 3. FAQ
// ---------------------------------------------------------------
const FAQ_GROUPS = [
  {
    id: 'faq-start',
    title: 'Getting started',
    items: [
      {
        q: 'Who can post on EchoBoard?',
        a: 'Students with a verified university email. The domain must end in .edu, or in .edu followed by a country code such as .edu.pk. Everyone else can browse, but every action button shows a lock.'
      },
      {
        q: 'Why do I need a university email?',
        a: 'So that real students write the feedback. The email only proves that you are a student, and the 6 digit code proves that the mailbox is yours. The email is never shown with a post.'
      },
      {
        q: 'I signed up with Gmail. Can I post later?',
        a: 'Yes. Open the profile menu and choose Verify university email. After the code, the same account becomes a student account.'
      },
      {
        q: 'My code did not arrive. What now?',
        a: 'Check your spam folder, wait for the 60 second countdown and ask for a new code. A code lasts 10 minutes and allows 5 tries. After 5 wrong tries you need a new one.'
      }
    ]
  },
  {
    id: 'faq-posting',
    title: 'Posting feedback',
    items: [
      {
        q: 'Can staff or admins see who wrote my post?',
        a: 'No. A post is saved under a one-way author code, never under your account. No page and no API returns that code, so nobody can read the author of a post.'
      },
      {
        q: 'Can I edit or delete my post?',
        a: 'Yes, for 10 minutes after you post. A countdown is shown in My posts. After that the post is locked.'
      },
      {
        q: 'How many posts can I write?',
        a: 'Up to 5 posts per hour. A post that is almost identical to one you wrote in the last 24 hours is refused.'
      },
      {
        q: 'What gets masked in my text?',
        a: 'Email addresses, web links, phone numbers, CNIC style numbers, registration numbers and a title followed by a name. They become [hidden]. Masking cannot catch every name, so use the Faculty category and a course target instead of writing a name.'
      },
      {
        q: 'Why was my post held for review?',
        a: 'Posts that contain a word from the banned list are saved as held. They only appear in the moderation queue until a moderator approves or rejects them.'
      },
      {
        q: 'What does the sentiment chip mean?',
        a: 'It blends the words you wrote with your star rating into Positive, Neutral or Negative. It always shows an icon and a word, never color alone. If scoring ever fails, the post is saved as Neutral and posting is never blocked.'
      },
      {
        q: 'What is me too, and what does Report do?',
        a: 'Me too means you share the problem. You can press it once per post or issue. Report sends a post to the moderators with a reason. You can report a post once.'
      }
    ]
  },
  {
    id: 'faq-issues',
    title: 'Issues and responses',
    items: [
      {
        q: 'How do complaints become an issue?',
        a: 'EchoBoard compares a new post with open issues about the same building or target from the last 30 days. If the wording is similar enough, the post joins that issue. Moderators can merge or split issues if the grouping is wrong.'
      },
      {
        q: 'What do the statuses mean?',
        a: 'Open: reported, not answered yet. Acknowledged: the university has seen it. In progress: work has started. Resolved: it is fixed. Only admins can change a status, and every change is written to the timeline.'
      },
      {
        q: 'How will I know something changed?',
        a: 'The bell in the top bar shows a badge when an issue you said me too to, or one that holds your post, changes status or gets an official response. It refreshes every 30 seconds.'
      },
      {
        q: 'What is the Wall of fixes?',
        a: 'The Resolved tab of the Issues page. It lists issues that were fixed, with their timeline, response time and resolution time.'
      }
    ]
  },
  {
    id: 'faq-polls-map',
    title: 'Polls and the map',
    items: [
      {
        q: 'Can anyone see how I voted?',
        a: 'No. Your vote is stored under a poll code that is different for every poll, and a unique rule blocks a second vote. Nobody can link a vote to a person or follow you from one poll to another.'
      },
      {
        q: 'Why can I not see the results of a poll?',
        a: 'The person who created it chose to hide results until it closes, to avoid bandwagon voting. For those polls the server sends no numbers at all until the closing time.'
      },
      {
        q: 'Why is there no department split in a poll?',
        a: 'A department needs at least 5 voters before its result is shown. A smaller group could point at the people in it.'
      },
      {
        q: 'Does the map know where I am?',
        a: 'No. Posts are pinned to a building, not to a point. Issues near me works only after you press it and allow location. The distance is calculated in your browser, and your position is never sent or saved.'
      },
      {
        q: 'Why do map pins have different shapes?',
        a: 'Pin color follows the average sentiment, and the shape changes too, so the map is readable without telling colors apart. The number on a pin or a bubble is the count of issues.'
      }
    ]
  },
  {
    id: 'faq-staff',
    title: 'Staff and accounts',
    items: [
      {
        q: 'How do moderators and admins get their role?',
        a: 'Only an admin can promote someone, from the Users and roles page. It works only for accounts with a verified university email, an admin cannot change their own role, and every change is written to the audit log.'
      },
      {
        q: 'What does the audit log show?',
        a: 'Every staff action: approvals, rejections, bans, merges, splits, status changes, official responses and role changes. It lists the staff member and the target, and never the author of a post.'
      },
      {
        q: 'What happens when a pseudonym is banned?',
        a: 'That pseudonym can no longer post, say me too or vote. The ban works on the one-way code, so the moderator never learns who the person is.'
      },
      {
        q: 'Can I delete my account?',
        a: 'Not in the app yet. It is planned, and the design removes your account, verification codes and notifications. Your posts stay and remain anonymous, because they never held a link to your account.'
      }
    ]
  }
]

function QuestionItem({ item, forceOpen }) {
  return (
    <details
      open={forceOpen}
      className="group lp-card overflow-hidden transition open:shadow-md"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left font-heading text-base font-bold text-ink-teal marker:hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-deep-teal [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 wrap-break-word">{item.q}</span>
        <ChevronDown
          size={20}
          aria-hidden="true"
          className="shrink-0 text-deep-teal transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <p className="border-t border-[#efe9db] px-5 py-4 text-sm leading-relaxed text-text-main">{item.a}</p>
    </details>
  )
}

export function Faq() {
  const [query, setQuery] = useState('')
  const search = query.trim().toLowerCase()

  // With a search text only the matching questions are listed, and they open by themselves
  const groups = useMemo(() => {
    if (!search) return FAQ_GROUPS

    return FAQ_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => `${item.q} ${item.a}`.toLowerCase().includes(search))
    })).filter((group) => group.items.length > 0)
  }, [search])

  const total = groups.reduce((sum, group) => sum + group.items.length, 0)

  return (
    <AboutShell
      icon={BookOpen}
      title="Frequently asked questions"
      intro="Short answers about signing in, posting, issues, polls, the map and privacy."
    >
      <div>
        <div className="relative max-w-xl">
          <label htmlFor="faq-search" className="sr-only">
            Search the questions
          </label>
          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            id="faq-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search, for example anonymous, code or poll"
            maxLength={100}
            autoComplete="off"
            className="h-11 w-full rounded-full border border-[#e7e1d3] bg-white pl-11 pr-11 text-sm text-text-main placeholder:text-text-muted focus:border-deep-teal focus:outline-2 focus:outline-bright-teal"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        <p aria-live="polite" className="mt-2 text-sm text-text-muted">
          {search ? `${total} ${total === 1 ? 'question matches' : 'questions match'}` : ' '}
        </p>
      </div>

      {total === 0 && (
        <div className="lp-card flex flex-col items-center p-10 text-center">
          <SearchX size={32} aria-hidden="true" className="text-deep-teal" />
          <h2 className="mt-3 font-heading text-xl font-bold text-ink-teal">No question matches</h2>
          <p className="mt-1 max-w-md text-sm text-text-muted">
            Try one other word, or read{' '}
            <Link to="/about/privacy" className="font-semibold text-deep-teal underline">
              Privacy and anonymity
            </Link>{' '}
            and{' '}
            <Link to="/about" className="font-semibold text-deep-teal underline">
              How it works
            </Link>
            .
          </p>
        </div>
      )}

      {groups.map((group) => (
        <Section key={group.id} id={group.id} title={group.title}>
          <div className="space-y-3">
            {group.items.map((item) => (
              <QuestionItem key={`${item.q}-${search ? 'open' : 'closed'}`} item={item} forceOpen={Boolean(search)} />
            ))}
          </div>
        </Section>
      ))}
    </AboutShell>
  )
}