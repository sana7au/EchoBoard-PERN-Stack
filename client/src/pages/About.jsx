import { ChevronDown, Ban, BookOpen, CircleCheck, Info, KeyRound, Layers, Lock, Megaphone, MessageSquareText, Minus, ShieldCheck, X } from 'lucide-react'

// ---------------------------------------------------------------
// Shared pieces of the three About pages
// ---------------------------------------------------------------
const th = 'border-b border-[#e7e1d3] bg-mist px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-teal'
const td = 'border-b border-[#efe9db] px-3 py-3 align-top text-sm text-text-main'

function AboutShell({ icon: Icon, title, intro, children }) {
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

      <div className="mt-8 space-y-10">{children}</div>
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
    text: 'A verified student submits feedback with a category, a target, a rating from 1 to 5 and text of up to 1000 characters. Personal details are masked before saving. The post can be edited or deleted for 10 minutes.'
  },
  {
    icon: Layers,
    title: 'Group',
    text: 'Similar complaints about the same building or target from the last 30 days are grouped into one issue, which shows its report count, average sentiment, first report date and trend.'
  },
  {
    icon: Megaphone,
    title: 'Act',
    text: 'An admin moves the issue through Open, Acknowledged, In progress and Resolved, and can post an official response. Supporters of the issue are notified.'
  },
  {
    icon: CircleCheck,
    title: 'Verify',
    text: 'Each step is recorded in a public timeline with the response time and the resolution time. Resolved issues are listed on the Wall of fixes.'
  }
]

const EMAIL_EXAMPLES = [
  ['sana@students.au.edu.pk', 'Student', 'The domain ends in .edu.pk.'],
  ['ali@mit.edu', 'Student', 'The domain ends in .edu.'],
  ['sara@gmail.com', 'Guest', 'Not a university email. The account is view only.'],
  ['fake@edu.example.com', 'Guest', 'The word edu is in the domain but not at its end.']
]

const ACCESS = {
  yes: { label: 'Yes', icon: CircleCheck, color: '#00694d' },
  locked: { label: 'Locked', icon: Lock, color: '#7a5200' },
  no: { label: 'No', icon: Minus, color: '#5f594b' }
}

// Visitor and guest share one column: they can browse, every action is locked or not offered
const ACCESS_ROWS = [
  ['Browse feedback, polls, the map and issues', 'yes', 'yes', 'yes', 'yes'],
  ['Post feedback; edit or delete own post within 10 minutes', 'locked', 'yes', 'yes', 'yes'],
  ['Me too and report', 'locked', 'yes', 'yes', 'yes'],
  ['Vote in polls', 'locked', 'yes', 'yes', 'yes'],
  ['Create polls', 'no', 'no', 'yes', 'yes'],
  ['Moderation queue and pseudonym bans', 'no', 'no', 'yes', 'yes'],
  ['Merge or split issues', 'no', 'no', 'yes', 'yes'],
  ['Change issue status and post official responses', 'no', 'no', 'no', 'yes'],
  ['Analytics, heatmap, CSV and PDF export', 'no', 'no', 'no', 'yes'],
  ['Manage roles and view the audit log', 'no', 'no', 'no', 'yes']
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

export function HowItWorks() {
  return (
    <AboutShell
      icon={Info}
      title="How EchoBoard works"
      intro="EchoBoard turns anonymous student feedback into collective issues, university action and visible resolution."
    >
      <Section id="how-cycle" title="The feedback cycle">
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
        id="how-accounts"
        title="Accounts and verification"
        intro="Anyone can browse. Posting, me too, reporting and voting require a verified university email. A 6 digit code sent to the email address verifies the account. The code expires after 10 minutes, allows 5 attempts and can be requested again after 60 seconds."
      >
        <div className="lp-card overflow-x-auto">
          <table className="w-full min-w-xl border-collapse">
            <caption className="sr-only">Account type by email address</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Email
                </th>
                <th scope="col" className={th}>
                  Account
                </th>
                <th scope="col" className={th}>
                  Reason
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
      </Section>

      <Section
        id="how-roles"
        title="Roles and permissions"
        intro="Actions that are not available show a lock and open the sign-in window. All permissions are enforced by the server."
      >
        <div className="lp-card overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse">
            <caption className="sr-only">Permissions by role</caption>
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
        <p className="mt-2 text-xs text-text-muted">Staff roles are assigned only by an admin.</p>
      </Section>
    </AboutShell>
  )
}

// ---------------------------------------------------------------
// 2. Privacy and anonymity
// ---------------------------------------------------------------
const STORED = [
  'Category and target',
  'Rating and text, after personal details are masked',
  'Sentiment label and score',
  'Building, floor and room, if selected',
  'Time of the post',
  'One one-way author code'
]

const NEVER_STORED = [
  'Name',
  'Email address or user id',
  'IP address (not saved in the database)',
  'Coordinates or device location',
  'Any link from a post to an account'
]

const CODES = [
  {
    name: 'Author code',
    where: 'Posts, reports and bans',
    why: 'Limits posting to 5 posts per hour, refuses near-identical posts and allows a pseudonym to be banned without identifying the person.'
  },
  {
    name: 'Activity code',
    where: 'Me too votes and notifications',
    why: 'Allows supporters of an issue to be notified. It differs from the author code, so a me too cannot be matched to a post.'
  },
  {
    name: 'Poll code',
    where: 'Poll votes',
    why: 'Differs for every poll, so votes cannot be linked across polls. A unique constraint prevents a second vote.'
  }
]

const MASKED = [
  'Email addresses and web links',
  'Phone numbers (+92 and 03xx formats)',
  'CNIC style numbers and registration numbers',
  'A title followed by a name (Dr., Prof., Sir, Mam)'
]

const STAFF_RULES = [
  'Moderators see the masked text and the report reason. They never see an author code.',
  'A ban blocks a pseudonym from posting, me too and voting, without revealing the person.',
  'The audit log records the staff member and the target of each action, never the author of a post.',
  'CSV exports and reports contain no author, user id, hash or email column.'
]

const SMALL_GROUP_RULES = [
  'A heatmap cell with fewer than 5 posts is hidden and shown as n<5.',
  'A poll result is split by department only when the department has at least 5 voters.',
  'The average mood of the week is hidden when fewer than 5 posts were written.',
  'A poll that hides its results until it closes sends no results from the server before the closing time.'
]

const LIMITS = [
  'Anonymity applies to other students and staff. An account exists for each user because the university email is verified.',
  'Anyone holding both the secret key and the users table could recompute the codes. The key is stored only in the server environment configuration, never in the database or in version control.',
  'All posts of one account share the same author code, which is required to limit abuse. No page or API displays it.',
  'Deleting an account removes the sign-in details and notifications. The posts, me too votes and poll votes stay, because they were never linked to the account.'
]

export function Privacy() {
  return (
    <AboutShell
      icon={ShieldCheck}
      title="Privacy and anonymity"
      intro="What EchoBoard stores, what it does not store, and the known limits of the anonymity design."
    >
      <Section id="priv-data" title="Data stored with a post">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="lp-card p-5">
            <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-ink-teal">
              <CircleCheck size={18} aria-hidden="true" style={{ color: '#00694d' }} />
              Stored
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
              Not stored
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-text-main">
              {NEVER_STORED.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <X size={15} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: '#a84300' }} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section
        id="priv-codes"
        title="One-way codes"
        intro="Three separate codes are created with a secret key that exists only on the server. They are kept apart so that activity in one area cannot be linked to another."
      >
        <div className="lp-card overflow-x-auto">
          <table className="w-full min-w-2xl border-collapse">
            <caption className="sr-only">The three one-way codes</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Code
                </th>
                <th scope="col" className={th}>
                  Stored with
                </th>
                <th scope="col" className={th}>
                  Purpose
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

      <Section id="priv-staff" title="Staff access">
        <ul className="space-y-2 text-sm text-text-main">
          {STAFF_RULES.map((rule) => (
            <li key={rule} className="lp-card flex items-start gap-3 p-4">
              <ShieldCheck size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
              {rule}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="priv-masking"
        title="Masking of personal details"
        intro="Before a post is saved, the following are replaced with [hidden]."
      >
        <div className="lp-card p-5">
          <ul className="space-y-2 text-sm text-text-main">
            {MASKED.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CircleCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-deep-teal" />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-[#efe9db] pt-3 text-sm text-text-muted">
            Pattern based masking cannot detect every personal name. To refer to a teacher, use the Faculty category and a
            course target such as CS-332 instead of writing the name.
          </p>
        </div>
      </Section>

      <Section id="priv-small" title="Protection of small groups">
        <ul className="space-y-2 text-sm text-text-main">
          {SMALL_GROUP_RULES.map((rule) => (
            <li key={rule} className="lp-card p-4">
              {rule}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="priv-location" title="Location">
        <div className="lp-card p-5 text-sm leading-relaxed text-text-main">
          A post is linked to a building, with an optional floor and room. No latitude or longitude is stored with a post.
          The Issues near me option works only after the user allows location access in the browser. The distance is
          calculated in the browser, so the position is neither sent to the server nor saved.
        </div>
      </Section>

      <Section id="priv-limits" title="Limitations">
        <ul className="space-y-2 rounded-2xl border border-[#e7e1d3] bg-vanilla p-5 text-sm leading-relaxed text-text-main">
          {LIMITS.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-teal" />
              {item}
            </li>
          ))}
        </ul>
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
        q: 'Do I need an account to use EchoBoard?',
        a: 'No. Anyone can browse the feedback feed, polls, campus map and issues without signing in. Posting, me too, reporting and voting need a student account.'
      },
      {
        q: 'Who can post on EchoBoard?',
        a: 'Students with a verified university email. The domain must end in .edu or in .edu followed by a country code, such as .edu.pk. A lookalike such as fake@edu.example.com does not count.'
      },
      {
        q: 'What is a guest account?',
        a: 'Signing up with a non-university email, such as Gmail, creates a guest account after the 6 digit code is verified. A guest has the same view only access as a visitor, with a saved session. Locked actions show a lock and offer to verify a university email.'
      },
      {
        q: 'Can a guest account become a student account?',
        a: 'Yes. Choose Verify university email in the profile menu. After the verification code is entered, the same account becomes a student account.'
      },
      {
        q: 'Can I sign in with Google?',
        a: 'Yes, when the Sign in with Google button is shown. Google confirms the email address, so no code is needed. A Google account with a university email becomes a student account and any other Google email becomes a guest account.'
      },
      {
        q: 'What if the verification code does not arrive?',
        a: 'Check the spam folder and request a new code after the 60 second wait. A code expires after 10 minutes and allows 5 attempts.'
      },
      {
        q: 'What are the password rules?',
        a: 'A password needs 8 to 72 characters with an upper case letter, a lower case letter, a number and a symbol. It cannot be a common password or contain the name part of the email. A strength meter shows which rules are still missing.'
      },
      {
        q: 'What if I forget my password?',
        a: 'Choose Forgot password? in the login window and enter your email. A 6 digit code is sent to it. Enter the code and a new password that meets the password rules. The code expires after 10 minutes and allows 5 attempts. After the reset, log in with the new password. Logins on other devices end. An account created with Google can use the same steps to set a password.'
      }
    ]
  },
  {
    id: 'faq-posting',
    title: 'Posting feedback',
    items: [
      {
        q: 'What can I write feedback about?',
        a: 'Choose a category (course, facility, event, faculty or other), a target such as CS-332, Library or Cafeteria, a rating from 1 to 5 and text of up to 1000 characters. A building, floor and room are optional.'
      },
      {
        q: 'Can staff see who wrote a post?',
        a: 'No. A post is stored under a one-way author code, never under the account. No page and no API returns that code.'
      },
      {
        q: 'Can I write the name of a teacher?',
        a: 'Please do not. A title followed by a name, such as Dr. or Prof., is replaced with [hidden], but masking cannot catch every name. Use the Faculty category and a course target such as CS-332 instead.'
      },
      {
        q: 'How is the sentiment of a post decided?',
        a: 'The star rating counts for 60 percent and the words of the text count for 40 percent. The result is shown as positive, neutral or negative with an icon and a label. If scoring ever fails, the post is saved as neutral and posting is not blocked.'
      },
      {
        q: 'Can a post be edited or deleted?',
        a: 'Yes, within 10 minutes of posting. The remaining time is shown in My posts. After that the post is final.'
      },
      {
        q: 'Are there posting limits?',
        a: 'Each pseudonym can post 5 times per hour. A post that is nearly identical to one made in the last 24 hours is refused. Text is limited to 1000 characters.'
      },
      {
        q: 'Why is a post held for review?',
        a: 'A post that contains a word from the banned list is saved with the status held. It is visible only in the moderation queue until a moderator approves or rejects it.'
      },
      {
        q: 'What are me too and report?',
        a: 'Me too shows that the user shares the problem. Report sends a post to the moderators with a reason. Each can be used once per post, and me too can also be used once per issue.'
      },
      {
        q: 'Where can I see everything I have done?',
        a: 'My posts lists your own posts with the edit countdown. My activity shows your posts, your me too votes, the issues you support and the polls you voted in. Only you can see these pages.'
      },
      {
        q: 'How do I find a post, issue or poll?',
        a: 'Use the search icon in the top bar. It searches posts, issues, polls and buildings. The feedback page also has filters for category, sentiment and building, and sorting by newest, oldest or most supported.'
      }
    ]
  },
  {
    id: 'faq-issues',
    title: 'Issues and responses',
    items: [
      {
        q: 'How are posts grouped into issues?',
        a: 'A new post is compared with open issues about the same building or target from the last 30 days. If the text is similar enough, it joins that issue. Two similar posts that are not yet in an issue create a new one. Moderators can merge or split issues to correct the grouping.'
      },
      {
        q: 'What does an issue page show?',
        a: 'The number of reports, the average sentiment, the date of the first report and a weekly trend. It also lists the supporting posts, the official responses and a timeline of every status change with the response time and the resolution time.'
      },
      {
        q: 'What do the issue statuses mean?',
        a: 'Open: reported, not yet answered. Acknowledged: seen by the university. In progress: work has started. Resolved: fixed. Only admins change a status, and every change is recorded in the timeline. Reopening a resolved issue needs a reason.'
      },
      {
        q: 'What is the Wall of fixes?',
        a: 'A tab on the Issues page that lists resolved issues, so students can see which problems were fixed and how long it took.'
      },
      {
        q: 'How are users notified of changes?',
        a: 'The notification bell shows a badge when an issue that the user supported, or that contains the user’s post, changes status or receives an official response. It refreshes every 30 seconds. Each event notifies a person once.'
      }
    ]
  },
  {
    id: 'faq-polls-map',
    title: 'Polls and the map',
    items: [
      {
        q: 'Who can create a poll?',
        a: 'Moderators and admins. A poll has a question, 2 to 6 options, single or multiple choice, a target (whole campus, department, course or facility), an optional start time and a closing time. It closes automatically at the closing time, and staff can also close it early.'
      },
      {
        q: 'Can anyone see how a user voted?',
        a: 'No. A vote is stored under a poll code that is different for every poll, and a unique constraint prevents a second vote.'
      },
      {
        q: 'Do poll results update live?',
        a: 'Yes, for polls that show results while they are open. Open the same poll in two windows and a new vote appears in the other window within about a second.'
      },
      {
        q: 'Why are some poll results not visible?',
        a: 'The creator of a poll can hide results until it closes. For those polls the server sends no results before the closing time. A department breakdown appears only when the department has at least 5 voters.'
      },
      {
        q: 'What do the pins on the map mean?',
        a: 'Each pin is a building. Nearby buildings merge into a numbered bubble when zoomed out. The colour and the shape both show the average sentiment, so the map is readable without colour: a circle with a check is positive, a square with a dash is neutral and a triangle is negative.'
      },
      {
        q: 'Can I filter the map?',
        a: 'Yes. Filter by category, sentiment, issue status and date range. The filters are kept in the address bar, so a filtered map can be shared as a link. Selecting a building opens a panel with its issue counts, its most common complaint and its recent posts.'
      },
      {
        q: 'Does the map store a user’s location?',
        a: 'No. Posts are linked to a building. The Issues near me option runs only after the user allows location access, and the distance is calculated in the browser without sending or saving the position.'
      }
    ]
  },
  {
    id: 'faq-staff',
    title: 'Staff and accounts',
    items: [
      {
        q: 'How do moderators and admins receive their role?',
        a: 'Only an admin can change a role, from the Users and roles page. The account must have a verified university email, an admin cannot change their own role, and each change is recorded in the audit log.'
      },
      {
        q: 'What can moderators do?',
        a: 'Moderators review held and reported posts (approve, reject or ban a pseudonym), merge or split issues, and create and manage polls. They never see author codes.'
      },
      {
        q: 'What do admins see in analytics?',
        a: 'Total feedback, open issues, resolution rate, average response time, a weekly sentiment trend, issues by department, top unresolved issues and a heatmap of sentiment by department and week. Filters apply to every chart, and the view can be exported as CSV or PDF without any identity columns.'
      },
      {
        q: 'Why do some heatmap cells show n<5?',
        a: 'A cell with fewer than 5 posts is hidden so that a small group cannot be identified. The same minimum applies to poll breakdowns and the average mood of the week.'
      },
      {
        q: 'What does the audit log contain?',
        a: 'Every staff action: approvals, rejections, bans, merges, splits, status changes, official responses, poll changes and role changes. It lists the staff member and the target, never the author of a post.'
      },
      {
        q: 'Can an account be deleted?',
        a: 'Yes. Open Account from the profile menu, choose Delete my account and type your email to confirm. Your sign-in details and notifications are removed. Your posts, me too votes and poll votes stay, because nothing links them to you. The only admin cannot delete the account until another admin exists, and an account that was banned cannot be deleted.'
      }
    ]
  }
]

function QuestionItem({ item }) {
  return (
    <details className="group lp-card overflow-hidden transition open:shadow-md">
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
  return (
    <AboutShell
      icon={BookOpen}
      title="Frequently asked questions"
      intro="Answers about accounts, posting, issues, polls, the map and privacy."
    >
      {FAQ_GROUPS.map((group) => (
        <Section key={group.id} id={group.id} title={group.title}>
          <div className="space-y-3">
            {group.items.map((item) => (
              <QuestionItem key={item.q} item={item} />
            ))}
          </div>
        </Section>
      ))}
    </AboutShell>
  )
}