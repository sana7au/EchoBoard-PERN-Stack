# EchoBoard
 
**Your campus. Your voice. Real change.**
 
EchoBoard is an anonymous campus feedback platform built as a full-stack PERN application (PostgreSQL, Express, React, Node.js). Verified students post feedback about courses, facilities, faculty and events under a one-way pseudonym. The system scores sentiment, groups similar complaints into a single issue, pins issues on a campus map, runs anonymous polls with live results, and gives staff a console for moderation, analytics and accountability.
 
> Course: Full Stack Development (CS301L), BS Computer Science, Air University, Aerospace and Aviation Campus, Kamra
> Activity: Complex Computing Activity (CCA), Fall 2026
> CLO mapping: CLO-1 (GA-4, C3) and CLO-2 (GA-6, C3)
> Instructor: M. Fahad Qasim (Demonstrator)
 
---
 
## Table of Contents
 
1. [Project Summary](#1-project-summary)
2. [Problem Statement and Objectives](#2-problem-statement-and-objectives)
3. [Intended Users and Roles](#3-intended-users-and-roles)
4. [Feature Overview](#4-feature-overview)
5. [Technology Stack and Justification](#5-technology-stack-and-justification)
6. [System Architecture](#6-system-architecture)
7. [Project Structure](#7-project-structure)
8. [Database Design](#8-database-design)
9. [Authentication, Authorization and Security](#9-authentication-authorization-and-security)
10. [Anonymity and Privacy Design](#10-anonymity-and-privacy-design)
11. [Administrative Panel (Staff Console)](#11-administrative-panel-staff-console)
12. [External Services and Integrations](#12-external-services-and-integrations)
13. [REST API Reference](#13-rest-api-reference)
14. [Frontend Details](#14-frontend-details)
15. [Setup and Installation](#15-setup-and-installation)
16. [Environment Variables](#16-environment-variables)
17. [Running the Application](#17-running-the-application)
18. [Demo Accounts and Demo Walkthrough](#18-demo-accounts-and-demo-walkthrough)
19. [Testing](#19-testing)
20. [Technical Challenges and Solutions](#20-technical-challenges-and-solutions)
21. [Known Limitations](#21-known-limitations)
22. [Future Improvements](#22-future-improvements)
23. [CCA Requirement Mapping](#23-cca-requirement-mapping)
24. [Project Statistics](#24-project-statistics)
25. [Team and Collaboration](#25-team-and-collaboration)
26. [Screenshots](#26-screenshots)
 
---
 
## 1. Project Summary
 
| Item | Details |
| --- | --- |
| Project title | EchoBoard: Anonymous Campus Feedback, Polls and Accountability Platform |
| Tagline | Your campus. Your voice. Real change. |
| Type | Single Page Application (React) with a REST API (Express) and a relational database (PostgreSQL) |
| Core idea | Student feedback, then a collective issue, then university action, then visible resolution |
| Cost | Zero. Every tool, library and service used is free |
| Runs locally | Yes. One command starts the client and the server together |
 
The product repeats one cycle on every screen:
 
```
Speak  ->  Group  ->  Act  ->  Verify
(feedback)  (one issue)  (university response)  (public timeline until resolved)
```
 
---
 
## 2. Problem Statement and Objectives
 
### Problem
 
Students often hold back honest feedback about courses, labs, the library, the cafeteria or faculty because they fear being identified. When feedback does reach the university, it arrives as scattered complaints. The same broken air conditioner may be reported by fourteen students in fourteen different ways, and there is rarely a visible record that anything was done about it.
 
### Objectives
 
1. Let verified students give honest feedback without revealing who they are, even to administrators.
2. Turn many similar complaints into one trackable issue automatically.
3. Show where on campus the problems are, so a building becomes a story: how many issues, how serious, how old.
4. Give staff a safe moderation tool and give admins a dashboard that shows where students are unhappy and whether the university is responding.
5. Make the university's response public through a status workflow, official responses and an accountability timeline.
6. Collect quick campus opinions through anonymous polls whose results update live.
7. Keep every privacy promise enforceable in the database structure itself, not only in the interface.
 
---
 
## 3. Intended Users and Roles
 
| Role | How it is obtained | Can do |
| --- | --- | --- |
| **Visitor** | Opens the site, no login | Browse the landing page, feed, polls, map and issues (view only) |
| **Guest** | Signs up with any non-university email, verified by OTP | Same as a visitor, plus a saved session. Action buttons show a lock |
| **Student** | Signs up with a university email ending in `.edu` (or `.edu.xx` such as `.edu.pk`), verified by OTP or Google | Post, edit or delete own post for 10 minutes, me too, report, vote, follow issues, get notifications |
| **Moderator** | Promoted by an admin | Student actions plus the moderation queue, ban pseudonyms, create and manage polls, merge and split issues |
| **Admin / department head** | Seeded or promoted by another admin | Everything above plus official responses, issue status changes, analytics, heatmap, CSV and PDF export, role management and the audit log |
 
### Permission matrix
 
| Action | Visitor / Guest | Student | Moderator | Admin |
| --- | :---: | :---: | :---: | :---: |
| Browse feed, polls, map, issues | Yes | Yes | Yes | Yes |
| Post feedback | Locked | Yes | Yes | Yes |
| Edit or delete own post (10 min) | Locked | Yes | Yes | Yes |
| Me too on a post or issue | Locked | Yes | Yes | Yes |
| Report a post | Locked | Yes | Yes | Yes |
| Vote in a poll | Locked | Yes | Yes | Yes |
| Notifications and My activity | Locked | Yes | Yes | Yes |
| Create a poll, manage polls | No | No | Yes | Yes |
| Moderation queue, approve, reject, ban pseudonym | No | No | Yes | Yes |
| Merge or split issues, duplicate review | No | No | Yes | Yes |
| Change issue status, post official response | No | No | No | Yes |
| Analytics, heatmap, CSV and PDF export | No | No | No | Yes |
| Manage roles, view audit log | No | No | No | Yes |
 
The lock icons in the interface are a convenience only. The server enforces every rule independently, and a guest token calling a student-only route receives `403`.
 
---
 
## 4. Feature Overview
 
EchoBoard is organised around five core features plus a foundation layer.
 
### Foundation: accounts, gate and navigation
 
* Email signup with a **6-digit OTP** (hashed code, 10 minute expiry, 5 attempts, 60 second resend cooldown).
* **Live email hint** in the gate modal while typing: university email detected (student), non-university email (guest), or invalid.
* **Sign in with Google** (optional). Google proves mailbox ownership, so no OTP is needed.
* Password login, **forgot password and reset** by emailed code, and **account deletion** with confirmation.
* **Gate modal with pending action memory**: if a visitor clicks "Me too", logs in, and verifies, the original action continues automatically.
* Animated **landing page**, sticky navigation bar with **hover mega menus** (keyboard accessible, touch aware, mobile drawer), global search, notification bell.
 
### F1. Anonymous Feedback and Sentiment
 
* Post with category (course, facility, event, faculty, other), target (for example `CS-332`, `Library`), rating 1 to 5, text up to 1000 characters, and an optional building, floor and room.
* **Personal detail masking** before saving: emails, links, phone numbers (+92 and 03xx formats), CNIC style numbers, registration numbers, and a title followed by a name (Dr., Prof., Sir, Mam).
* **Banned word scan**: matching posts are saved as `held` and appear only in the moderation queue.
* **Sentiment scoring** on every post: the star rating (60 percent) is blended with the text score from the `sentiment` package (40 percent). If scoring fails, the post is saved as neutral and posting is never blocked.
* **Abuse protection**: 5 posts per hour per pseudonym (counted from the database), and near-duplicate detection (trigram similarity of 0.8 or higher) within 24 hours.
* Searchable, filterable feed with **keyset pagination** and sorting by newest, oldest or most supported.
* **Me too** (once per person per post) and **report with a reason** (once per person per post).
* **Edit or delete within 10 minutes** with a live countdown on the My posts page.
* **My activity** page: own posts, me-toos, supported issues and poll votes.
 
### F2. Anonymous Polls with Live Results
 
* Staff create polls: question, 2 to 6 options, type (single or multiple choice), target (whole campus, department, course or facility), optional start time, closing time and a live or hidden results setting.
* **One vote per person per poll**, enforced by a unique index on `(poll_id, voter_hash)`, even against two parallel requests.
* **Live results over Socket.io** with one room per poll and updates throttled to at most one per second.
* **Hidden-until-close** polls expose no numbers at all (not even the voter count) until they close.
* **Department split** of results, shown only for groups of at least 5 voters (`MIN_GROUP_SIZE`).
* A scheduled job (`node-cron`) opens and closes polls automatically. Staff can also close a poll early or delete it.
 
### F3. Interactive Campus Map
 
* Leaflet map with OpenStreetMap tiles and **marker clustering**. One pin per building with a count badge.
* Pins use **colour, shape and a count** together (circle with check, square with dash, triangle with exclamation, empty dashed circle) so colour is never the only signal.
* Filters by category, sentiment, issue status and date range, stored in the address bar so links can be shared.
* Building side panel (desktop) or bottom sheet (mobile) with counts, most common complaint, busiest category and recent posts. Counts always match the feed.
* **Location picker** in the post form (building list or tap the map). The post stores only the building id, floor and room. No latitude or longitude is stored with a post.
* **Issues near me** (optional): the browser calculates distance locally against the building list. The position never leaves the device and is never saved.
* The map API returns only buildings inside the visible bounds, capped at 500 pins per request.
 
### F4. Issue Clusters and Accountability Timeline
 
* **Automatic clustering** with TF-IDF vectors and cosine similarity (default threshold 0.35). A new post joins a matching active issue of the same building or target from the last 30 days, or two similar unclustered posts create a new issue with an auto-generated title.
* Clustering runs in the background. A failure is logged, the post stays saved, and a retry job runs every 10 minutes.
* Each issue shows report count, average sentiment, first-reported date and a weekly trend (up, flat, down).
* **Status workflow**: Open, Acknowledged, In progress, Resolved, with allowed transitions only. Reopening needs a reason.
* **Official responses** from admins, shown publicly on the issue.
* **Accountability timeline** built from status history and responses, with response time and resolution time.
* **Wall of fixes** tab for resolved issues.
* **In-app notifications** for people who said me too or whose post is in the issue, with an unread badge refreshed every 30 seconds.
* **Duplicate review panel** for moderators with similarity score, shared keywords, and merge or split actions.
 
### F5. Staff Console: Moderation and Analytics
 
* **Moderation queue** with Held, Reported and Action history tabs: approve, reject or ban a pseudonym. Moderators never see author hashes.
* **Audit log** of every staff action (admin only), with filters and search.
* **Analytics dashboard**: KPI cards, weekly trend, issues by department, top unresolved issues, filters by date range, category, department and sentiment.
* **Sentiment heatmap** by department (rows) and week (columns) with a colourblind-safe scale. Cells with fewer than 5 posts are hidden. Clicking a cell opens a drill-down drawer.
* **CSV export** (Excel friendly) and **PDF report** of the filtered view, with no identity columns.
* **Users and roles** page to search users and promote or demote verified university accounts.
* **Manage polls** page to review, close or delete polls.
 
---
 
## 5. Technology Stack and Justification
 
| Layer | Technology | Why it was chosen |
| --- | --- | --- |
| Frontend framework | **React 19** with **Vite** | Required by the CCA. Fast dev server, simple build |
| Routing | **React Router 7** | Client-side navigation for the SPA, nested layouts for the staff area |
| Styling | **Tailwind CSS 4** plus a small custom stylesheet | Consistent design tokens (teal, white, vanilla, off-white) with little CSS to maintain |
| Icons | **lucide-react** | One consistent line icon style, used with text labels |
| Charts | **Recharts** | Trend and department charts for the analytics page |
| Map | **Leaflet**, **react-leaflet 5**, **leaflet.markercluster** | Free, keyless maps with OpenStreetMap tiles |
| Live updates | **socket.io-client** | Live poll results |
| Backend | **Node.js** and **Express 5** | Large ecosystem, JSON REST API, easy middleware |
| Validation | **zod** | One schema per route, clear error messages |
| Database | **PostgreSQL** | Votes, clusters and status history are relational data. Constraints enforce one vote per person cleanly |
| ORM | **Sequelize 6** (with `pg`) | Models, associations, transactions and row locks, with parameterized queries only |
| Authentication | **JWT** (`jsonwebtoken`), **bcryptjs** | Stateless API, pure JavaScript hashing that installs cleanly on Windows |
| Security headers | **helmet**, **cors**, **express-rate-limit** | Standard hardening |
| Real time | **socket.io** | Rooms per poll, with a simple fallback to normal requests |
| Scheduling | **node-cron** | Poll opening and closing, clustering retry |
| Sentiment | **sentiment** (AFINN based) | Free, offline text scoring |
| Email | **nodemailer** (SMTP) or **Brevo API** | OTP and password emails, console fallback in development |
| Social login | **google-auth-library** and Google Identity Services | Verified Google sign-in |
| PDF export | **pdfkit** | Server-side PDF report |
| Dev tooling | **nodemon**, **concurrently**, **oxlint** | Auto restart, one-command start, linting |
 
### Why PostgreSQL with an ORM
 
The data is strongly relational: a post belongs to a building and department, an issue owns many posts, votes, history rows and responses, and a poll owns options and votes. SQL constraints (primary keys, unique indexes, foreign keys with `ON DELETE` rules, enums) enforce the privacy and integrity rules at the database level. Sequelize provides the object layer while keeping every query parameterized, and its transactions and row locks protect multi-step writes such as voting, merging issues and changing status.
 
---
 
## 6. System Architecture
 
```
+-----------------------------+        HTTPS / JSON (REST)         +-----------------------------------+
|        React SPA            | ---------------------------------> |        Express 5 API              |
|  (Vite, Tailwind, Router)   | <--------------------------------- |  helmet, CORS whitelist, zod,     |
|                             |                                    |  JWT auth, role guards, rate      |
|  AuthContext, Notifications |        WebSocket (Socket.io)       |  limits, centralised error shape  |
|  Context, custom hooks      | <--------------------------------> |                                   |
+-----------------------------+      poll:join / poll:update       |  Routes -> Utils (mask, sentiment,|
        |                                                          |  cluster, hmac, analytics, csv)   |
        | Leaflet tiles (OpenStreetMap)                            |  Realtime (Socket.io rooms)       |
        | Google Identity Services (optional)                      |  Jobs (node-cron)                 |
        v                                                          +-----------------+-----------------+
  External services                                                                  |
                                                                                     | Sequelize ORM (pool)
                                                                                     v
                                                                        +--------------------------+
                                                                        |      PostgreSQL          |
                                                                        |  18 tables, constraints, |
                                                                        |  indexes, transactions   |
                                                                        +--------------------------+
                                                                                     ^
                                                          Nodemailer / Brevo (OTP emails), Google token verification
```
 
### Request flow example: posting feedback
 
1. The student submits the 3-step form. `POST /api/posts` carries a JWT.
2. `requireAuth` checks the token and reloads the user from the database. `requireStudent` checks the role. `checkNotBanned` derives the author hash and checks the ban table.
3. zod validates the body. Text is stripped of HTML, personal details are masked, and banned words are scanned.
4. Sentiment is scored (never throws).
5. Inside a per-author lock and a transaction: the 5 posts per hour limit and the duplicate check run, then the post is created with the author **hash**, never a user id.
6. The API answers at once. Clustering is queued in the background and the retry job covers failures.
 
### Key design decisions
 
* **Stateless API.** Sessions live in the JWT, so the server can run on any Node host.
* **One error shape** everywhere: `{ "error": { "code": "...", "message": "..." } }`, so the client has a single toast handler.
* **Server always enforces.** Role checks read the role from the database on every request, so a demoted account loses access immediately.
* **Failure isolation.** Sentiment, clustering, notifications, the department split and email sending can fail without blocking the main action.
* **Single process design.** Cron jobs and Socket.io run inside the API process, which keeps deployment simple.
 
---
 
## 7. Project Structure
 
```
EchoBoard/
├── package.json                 Root scripts: dev, db:reset, seed, db:init
├── README.md
├── .gitignore
├── server/
│   ├── .env.example             Copy to .env and fill in
│   ├── package.json
│   ├── tests/
│   │   └── smoke.test.js        End-to-end API checks (node:test)
│   └── src/
│       ├── app.js               Express setup, middleware, route mounting
│       ├── server.js            HTTP server, Socket.io, scheduled jobs
│       ├── config/env.js        Environment loading and validation
│       ├── db/
│       │   ├── sequelize.js     Connection and pool
│       │   ├── models.js        All 18 models and associations
│       │   ├── init.js          Create missing tables and seed (non destructive)
│       │   ├── reset.js         Drop, rebuild and seed (blocked in production)
│       │   ├── seed.js          Departments, buildings, demo accounts
│       │   ├── campusBuildings.js   Campus building list with coordinates
│       │   ├── osmBuildings.js  Helper to list buildings from OpenStreetMap
│       │   └── mailCheck.js     Checks SMTP settings
│       ├── middleware/          auth.js, rateLimit.js, errors.js
│       ├── routes/              auth, posts, polls, issues, map, notifications,
│       │                        home, search, me, staff, staffPolls, admin,
│       │                        analytics, staffExportPdf
│       ├── realtime/            pollSocket.js, keyedThrottle.js
│       ├── jobs/                pollCloser.js, clusterRetry.js
│       └── utils/               hmac, mask, sentiment, cluster, clusterPost,
│                                trigram, mutex, notify, audit, analytics,
│                                weeks, exportScope, csv, mapFilters, mailer,
│                                emailRules, password, googleAccount, pollResults
└── client/
    ├── index.html
    ├── vite.config.js           Dev proxy for /api and /socket.io
    ├── vercel.json              SPA rewrite for static hosting
    ├── server.js                Small static server for the built app
    ├── .env.example
    └── src/
        ├── main.jsx, App.jsx    Providers and route table
        ├── index.css            Theme tokens and animations
        ├── context/             AuthContext, NotificationsContext
        ├── lib/                 api client, gates, roles, menu, socket,
        │                        data hooks, helpers (46 files)
        ├── components/          65 reusable components
        └── pages/               19 pages + 6 staff pages
```
 
---
 
## 8. Database Design
 
PostgreSQL database `echoboard_db`, accessed only through Sequelize models in `server/src/db/models.js`. IDs are UUIDs. The schema is created from the models (`sync`), so no manual SQL is needed. **No PostgreSQL extension is required.**
 
### 8.1 Tables (18)
 
**Group A: accounts and campus**
 
| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | id, email, password_hash, google_sub, password_changed_at, role, department_id, is_verified, created_at | Email unique and stored lowercase. Role enum: guest, student, moderator, admin |
| `otp_codes` | id, user_id, code_hash, purpose, expires_at, attempts, used_at | Code stored hashed. Purposes: register, login, upgrade, reset. Cascade delete with the user |
| `departments` | id, code, name | Code unique |
| `buildings` | id, code, name, latitude, longitude, department_id | One center point per building. Code unique |
| `banned_pseudonyms` | author_hash (PK), reason, banned_by, banned_at | Bans a hash, not a person |
 
**Group B: feedback**
 
| Table | Key columns | Notes |
| --- | --- | --- |
| `posts` | id, author_hash, category, target, rating, content, sentiment_label, sentiment_score, status, hold_reason, department_id, building_id, floor, room, cluster_id, cluster_checked_at, upvote_count, editable_until, created_at | **No user_id column.** Rating 1 to 5, content up to 1000 characters. Status: published, held, rejected, deleted |
| `post_votes` | post_id, activity_hash, created_at | Composite primary key gives one me-too each |
| `post_reports` | id, post_id, reporter_hash, reason, status, created_at | Unique `(post_id, reporter_hash)`. Status: open, actioned, dismissed |
 
**Group C: issues and accountability**
 
| Table | Key columns | Notes |
| --- | --- | --- |
| `clusters` | id, title, category, target, status, department_id, building_id, report_count, avg_sentiment, first_reported_at, last_reported_at, supporter_count, acknowledged_at, resolved_at, updated_at | Status: open, acknowledged, in_progress, resolved. Stats are recalculated from published posts |
| `cluster_votes` | cluster_id, activity_hash, created_at | Composite primary key, one me-too per issue |
| `cluster_status_history` | id, cluster_id, old_status, new_status, note, changed_by, changed_at | Feeds the accountability timeline |
| `official_responses` | id, cluster_id, admin_id, body, created_at | Public responses |
| `notifications` | id, recipient_hash, event_key, title, message, link, is_read, created_at | Addressed by activity hash. Unique `(recipient_hash, event_key)` so an event notifies a person once |
 
**Group D: polls**
 
| Table | Key columns | Notes |
| --- | --- | --- |
| `polls` | id, question, poll_type, target_type, target_id, show_live, status, opens_at, closes_at, created_by, created_at | Type: single or multiple. Status: upcoming, open, closed |
| `poll_options` | id, poll_id, option_text, position | Unique `(poll_id, position)`. 2 to 6 options per poll |
| `poll_votes` | id, poll_id, voter_hash, voter_department_id, created_at | Unique `(poll_id, voter_hash)` named `poll_votes_one_per_person` |
| `poll_vote_options` | vote_id, option_id | Supports multiple choice |
 
**Group E: audit**
 
| Table | Key columns | Notes |
| --- | --- | --- |
| `audit_logs` | id, actor_id, action, entity_type, entity_id, details (JSONB), created_at | Staff actions only. Never stores an author |
 
### 8.2 Relationships
 
* `users` belong to `departments`. `posts` belong to `departments`, `buildings` and optionally one `cluster`, but **never to a user**.
* A `cluster` has many posts, votes, status history rows and official responses.
* A `poll` has many options and votes. Each vote has one or more chosen options.
* `buildings` belong to `departments`. Deleting a department sets the link to `NULL`.
 
### 8.3 Important indexes and constraints
 
| Index or constraint | Purpose |
| --- | --- |
| `posts (created_at DESC, id DESC)` and partial index on published posts | Fast feed with keyset pagination |
| `posts (upvote_count DESC, created_at DESC, id DESC)` partial on published | Fast "most supported" sort |
| `posts (status, created_at)`, `(department_id, created_at)`, `(building_id)`, `(cluster_id)`, `(author_hash, created_at)` | Moderation queue, heatmap, map pins, issue detail, rate limit and duplicate check |
| `clusters (status, updated_at)`, `(building_id)`, `(target)`, `(department_id)` | Issue lists and clustering candidate search |
| Unique `(poll_id, voter_hash)` | One vote per person per poll, race safe |
| Primary keys on `post_votes` and `cluster_votes` | One me-too per person |
| Unique `(post_id, reporter_hash)` | One report per person per post |
| Unique `(recipient_hash, event_key)` | No duplicate notifications |
| Enums for role, category, sentiment, status | Invalid values cannot be stored |
 
### 8.4 Transactions and locking
 
* Vote plus chosen options are written in **one transaction**.
* Me-too inserts and the stored counter are updated **together**.
* Status change, history row and audit row are written **together**, with the issue row locked first.
* Merge and split run under the same lock as the clustering engine, in one transaction.
* OTP guesses are counted under a row lock so parallel guesses cannot beat the 5 attempt limit.
 
### 8.5 Setup scripts
 
| Command | What it does |
| --- | --- |
| `npm run db:reset` | Drops every model table, rebuilds from the models and seeds. **Blocked when `NODE_ENV=production`** |
| `npm run db:init` | Creates missing tables and runs the seed without dropping data |
| `npm run seed` | Re-runs only the seed (updates by unique code) |
 
The seed creates 6 departments, 9 campus buildings and 3 demo accounts. Feedback, polls and issues are created through the application itself.
 
---
 
## 9. Authentication, Authorization and Security
 
### 9.1 Authentication
 
| Mechanism | Detail |
| --- | --- |
| Registration | Email and password. Email is classified as student (`.edu` or `.edu.xx` domain ending), guest, or invalid. Lookalikes such as `fake@edu.example.com` are guests |
| Email verification | 6-digit OTP, stored hashed (bcrypt), 10 minute expiry, 5 attempts, 60 second resend cooldown |
| Login | Email and password. Unknown emails take about as long as real ones (dummy hash comparison) |
| Sessions | JWT (HS256) with a 2 hour expiry. The client stores it and sends it as a Bearer token |
| Session invalidation | `password_changed_at` makes tokens issued before a password change invalid |
| Password rules | 8 to 72 bytes, upper and lower case, a number, a symbol, not a common password (including leetspeak variants), and not containing the email name. A strength meter runs in the browser with the same rules |
| Password reset | Emailed code. Responses are identical whether or not an account exists |
| Google sign-in | ID token verified on the server (signature, audience, verified email) |
| Account deletion | Requires typing the account email. Removes the user, OTPs and notifications. Posts stay and remain anonymous. The last admin and banned accounts cannot be deleted |
 
### 9.2 Authorization
 
* `requireAuth` verifies the token and **reloads the user from the database** (role, verified flag, password change time).
* `requireStudent`, `requireStaff` and `requireAdmin` guard routes by role. Guests receive `GUEST_VIEW_ONLY`.
* `checkNotBanned` blocks banned pseudonyms from posting, voting and me-too without revealing the person.
* A moderator cannot moderate their own post, and an admin cannot change their own role.
* Only verified university accounts can be promoted to student or staff roles.
* On the client, one gate configuration (`lib/gates.js`) decides which actions are locked. `StaffLayout` checks the role for every staff page, and the Staff Console menu is not rendered for other users.
 
### 9.3 Security controls
 
| Risk | Control |
| --- | --- |
| SQL injection | Sequelize with parameterized queries only. LIKE wildcards are escaped in searches |
| Cross-site scripting | React escapes output. Input is stripped of HTML tags and control characters. Helmet adds security headers |
| Brute force | 100 requests per 15 minutes per IP on auth routes, OTP attempt limits, search limited to 60 per minute per IP |
| Spam | 5 posts per hour per pseudonym, duplicate detection, one report per person per post |
| CORS | Whitelist from `CLIENT_ORIGIN`. Socket.io uses the same whitelist |
| Request size | JSON body limited to 100 KB |
| CSV injection | Cells starting with `=`, `+`, `-` or `@` are neutralised in exports |
| Identity exposure | See section 10 |
| Secrets | JWT and HMAC secrets are required, at least 32 characters, must differ, and live only in `.env` |
| Double actions | Unique constraints, composite keys, transactions and row locks |
 
---
 
## 10. Anonymity and Privacy Design
 
Privacy rules are enforced by the data structure, not only by interface promises.
 
### Three separate one-way hashes (HMAC-SHA256 with `HMAC_SECRET`)
 
| Hash | Built from | Stored in | Why separate |
| --- | --- | --- | --- |
| `author_hash` | `author:` + user id | posts, post_reports, banned_pseudonyms | Allows rate limiting and banning without knowing the person |
| `activity_hash` | `activity:` + user id | post_votes, cluster_votes, notifications | Me-toos and notifications cannot be matched to authors |
| `voter_hash` | `poll:` + poll id + user id | poll_votes | Different in every poll, so votes cannot be tracked across polls |
 
### Privacy rules in practice
 
* The `posts` table has **no user id**. APIs never return any hash.
* Notifications are created when the person asks for them, using only their own hashes for that request. No author hash is ever stored next to an activity hash.
* Audit logs record the staff member and the target, never the author. The audit viewer also drops any key that looks like a hash or author.
* Request logging does not record IP addresses for feedback routes (no request logger is installed).
* **Minimum group size of 5** (`MIN_GROUP_SIZE`): heatmap cells, department splits, exports and the weekly mood show nothing for smaller groups.
* **Location privacy**: only a building id, floor and room are stored. Device location is calculated in the browser and never sent.
* A department is assigned from the feedback **target** or **building**, never from the author's own department.
* The post form states honestly that pattern masking cannot catch every name.
 
**Honest limit:** anyone holding both the secret and the users table could recompute the hashes. That is why the secret exists only in the environment file and never in the database or Git.
 
---
 
## 11. Administrative Panel (Staff Console)
 
The Staff Console is a separate area under `/staff`, wrapped in `StaffLayout`, which checks the role before rendering. Every API route behind it re-checks the role on the server.
 
| Page | Route | Access | Management operations |
| --- | --- | --- | --- |
| Moderation queue | `/staff/moderation` | Moderator, Admin | Review held and reported posts. **Approve** (publishes and starts clustering), **reject**, **ban pseudonym** (with a required reason, also rejects the pseudonym's other held posts). Action history tab. Duplicate issues panel with **merge** and **split** |
| Analytics and heatmap | `/staff/analytics` | Admin | KPI cards, weekly trend, issues by department, top unresolved issues, department by week sentiment heatmap with drill-down drawer, filters, **CSV export** and **PDF report** |
| Printable report | `/staff/analytics/report` | Admin | Print-friendly summary of the filtered view |
| Manage polls | `/staff/polls` | Moderator, Admin | List all polls with status tabs and search, **close a poll early**, **delete a poll** (polls with votes need an admin) |
| Users and roles | `/staff/users` | Admin | Search users, view role counts, **promote or demote** verified university accounts with a note |
| Audit log | `/staff/audit` | Admin | Every staff action with filters by entity, action, text and date range |
 
Admins also manage issues from the public issue page: **change status** along the allowed workflow, **post official responses**, and review duplicates.
 
### Dashboard statistics
 
* Total feedback and sentiment split
* Open issues and resolution rate
* Average response time (first report to first acknowledgement)
* Average resolution time
* Weekly sentiment trend with new and resolved issues per week
* Issues by department with resolution rate
* Top unresolved issues by reports, me-toos and age
 
---
 
## 12. External Services and Integrations
 
| Service or library | Used for | Notes |
| --- | --- | --- |
| **Google Identity Services** and **google-auth-library** | Sign in with Google | Optional. If `GOOGLE_CLIENT_ID` is empty, the button is hidden and email signup still works |
| **SMTP via Nodemailer** or **Brevo transactional email API** | OTP, password reset and password changed emails | If neither is configured, codes print in the server terminal so development works offline |
| **OpenStreetMap tiles with Leaflet** | Interactive campus map | Free and keyless. A friendly message appears if tiles cannot load, and the building list page still works |
| **Socket.io** | Live poll results | Rooms per poll, throttled updates |
| **sentiment** (AFINN lexicon) | Text sentiment scoring | Blended with the star rating |
| **TF-IDF and cosine similarity** (own implementation) | Automatic complaint clustering | Free, no API key |
| **PDFKit** | Server-generated PDF reports | Built-in fonts, Latin characters only |
| **Google Fonts** (Fraunces and Inter) | Typography | System fallbacks keep the site usable offline |
 
The sentiment and clustering modules are the application's text intelligence layer. Both run locally, so no paid AI service is needed.
 
---
 
## 13. REST API Reference
 
Base URL in development: `http://localhost:5000/api`. All errors use `{ "error": { "code", "message" } }`. "Auth" means a Bearer JWT is required.
 
### Health
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Server and database status |
 
### Authentication (`/auth`)
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/check-email` | Public | Returns student, guest or invalid (live hint) |
| POST | `/register` | Public | Create account and send OTP |
| POST | `/verify-otp` | Public | Verify the 6-digit code |
| POST | `/resend-otp` | Public | New code after the cooldown |
| POST | `/login` | Public | Returns token and user |
| POST | `/forgot-password` | Public | Send reset code |
| POST | `/reset-password` | Public | Set a new password with the code |
| GET | `/providers` | Public | Tells the client whether Google sign-in is set up |
| POST | `/google` | Public | Sign in with a Google ID token |
| GET | `/me` | Auth | Current session |
| DELETE | `/account` | Auth | Delete own account |
 
### Feedback (`/posts`)
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/` | Public | Feed. Query: `q`, `category`, `sentiment`, `buildingId`, `sort` (newest, oldest, top), `limit`, `cursor` |
| GET | `/mine` | Student+ | Own posts with edit countdown |
| GET | `/:id` | Public | One published post |
| POST | `/` | Student+ | Create a post |
| PATCH | `/:id` | Student+ | Edit within the window |
| DELETE | `/:id` | Student+ | Delete within the window |
| POST | `/:id/upvote` | Student+ | Me too |
| POST | `/:id/report` | Student+ | Report with a reason |
 
### Polls (`/polls`)
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/` | Public | List by `status` (open, upcoming, closed) with paging |
| GET | `/targets` | Staff | Departments and buildings for the create form |
| GET | `/:id` | Public | Poll and options |
| GET | `/:id/results` | Public | Results (hidden polls return no numbers while open) |
| POST | `/` | Staff | Create a poll |
| POST | `/:id/vote` | Student+ | Vote once |
 
Socket.io events: `poll:join` (acknowledged with current results), `poll:leave`, and `poll:update` from the server.
 
### Issues (`/issues`)
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/` | Public | List with `status`, `sort`, `category`, `buildingId`, paging |
| GET | `/:id` | Public | Issue with posts, history and responses |
| POST | `/:id/upvote` | Student+ | Me too on an issue |
| POST | `/merge` | Staff | Merge one issue into another |
| POST | `/:id/split` | Staff | Split chosen posts into a new issue |
| PATCH | `/:id/status` | Admin | Change status along the workflow |
| POST | `/:id/responses` | Admin | Post an official response |
 
### Map and buildings
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/buildings` | Public | All buildings with stats |
| GET | `/map/pins` | Public | Pins in the visible bounds (`south`, `west`, `north`, `east`) with filters, capped at 500 |
| GET | `/buildings/:id/summary` | Public | Building panel data |
 
### Notifications, activity, search, home
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/notifications/unread-count` | Student+ | Bell badge (also creates missing notifications) |
| GET | `/notifications` | Student+ | List |
| POST | `/notifications/read-all` | Student+ | Mark all read |
| PATCH | `/notifications/:id/read` | Student+ | Mark one read |
| GET | `/me/activity` | Student+ | Own posts, me-toos, supported issues, poll votes |
| GET | `/search?q=` | Public | Posts, issues, polls and buildings |
| GET | `/home/overview` | Public | Counters, mood of the week, trending issues, latest feedback, recent responses |
 
### Staff (`/staff`)
 
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/queue` | Staff | Held, reported or history tab |
| POST | `/posts/:id/approve` | Staff | Approve or keep a post |
| POST | `/posts/:id/reject` | Staff | Reject a post |
| POST | `/posts/:id/ban` | Staff | Ban the pseudonym behind a post |
| GET | `/duplicates` | Staff | Possible duplicate issue pairs |
| GET | `/polls` | Staff | All polls with counts |
| PATCH | `/polls/:id/close` | Staff | Close a poll now |
| DELETE | `/polls/:id` | Staff | Delete a poll (admin if it has votes) |
| GET | `/users` | Admin | User list with role counts |
| PATCH | `/users/:id` | Admin | Change a role |
| GET | `/audit` | Admin | Audit log |
| GET | `/export.csv` | Admin | CSV export |
| GET | `/export.pdf` | Admin | PDF report |
| GET | `/analytics/summary` | Admin | KPI numbers |
| GET | `/analytics/trend` | Admin | Weekly trend |
| GET | `/analytics/by-department` | Admin | Per department figures |
| GET | `/analytics/top-issues` | Admin | Top unresolved issues |
| GET | `/analytics/heatmap` | Admin | Department by week grid |
| GET | `/analytics/heatmap/posts` | Admin | Posts behind one heatmap cell |
 
---
 
## 14. Frontend Details
 
### Pages
 
Public: Landing, Home, Feedback (feed, most supported), Post Feedback (3 step form), Polls (Active, Upcoming, Completed), Poll Detail, Campus Map, Building List, Issues Near Me, Issues (All, In progress, Wall of fixes, Most supported), Issue Detail, About (How it works, Privacy and anonymity, FAQ), 404.
 
Signed in: My Posts, My Activity, Notifications, Account, Create Poll.
 
Staff: Moderation, Analytics, Report, Manage Polls, Users, Audit.
 
### React concepts demonstrated
 
| Concept | Where it is used |
| --- | --- |
| `useState`, `useEffect` | Forms, data loading, countdowns across the app |
| `useRef`, `useCallback`, `useMemo` | Focus management, debounced search, stable handlers, derived data |
| `useContext` with providers | `AuthContext` (session, gate, pending action), `NotificationsContext` (bell count), `ToastProvider` |
| `useSyncExternalStore`, `useId` | Media query hook, accessible form ids |
| Custom hooks | `useFeed`, `usePolls`, `usePollLive`, `useIssues`, `useMapPins`, `useMyLocation`, `useAnalytics`, `useHeatmap`, `useStaffQueue`, `useFocusTrap`, `useTicker`, `useMediaQuery` and more (24 data and behaviour hooks) |
| Routing | Nested layouts (`AppLayout`, `StaffLayout`), dynamic routes, URL-based filters |
| Error handling | `ErrorBoundary` reset on navigation, toast messages, per-page error and retry states |
| Controlled forms with validation | Post form, poll form, login and OTP, password strength meter |
| Optimistic updates | Me too with a pop animation |
| Keyset ("load more") pagination | Feed and lists |
 
### UI and accessibility
 
* Theme: Deep Teal `#0F766E`, Ink Teal `#134E4A`, Vanilla `#F6E9C9`, Off-white `#FAF7F0`, white cards.
* **Colourblind-safe** status and sentiment colours, always paired with an icon and a text label.
* Responsive layout (tested at 360, 768 and 1280 px), hamburger drawer under 900 px, bottom sheet on mobile map.
* Keyboard support for menus and modals (focus trap, Escape to close, `aria-expanded`), reduced motion respected.
* Skeleton loaders instead of spinners, toast messages instead of blocking alerts.
 
---
 
## 15. Setup and Installation
 
### Prerequisites
 
| Tool | Version |
| --- | --- |
| Node.js | 18 or newer (20 LTS recommended) |
| npm | Installed with Node.js |
| PostgreSQL | 14 or newer (16 recommended) |
| Git | Any recent version |
| Browser | Chrome or Edge |
 
The project is written to run on **Windows 11** (PowerShell) and also works on macOS and Linux. No Docker, WSL, PostGIS or paid service is needed. Password hashing uses pure JavaScript `bcryptjs`, so no C++ build tools are required.
 
### Step 1: Get the code
 
```bash
git clone <repository-url> EchoBoard
cd EchoBoard
```
 
(When using the submitted ZIP, extract it and open a terminal in the extracted folder.)
 
### Step 2: Install dependencies
 
```bash
npm install
npm install --prefix server
npm install --prefix client
```
 
### Step 3: Create the database
 
Open **pgAdmin** (installed with PostgreSQL), or `psql`, and create an empty database:
 
```sql
CREATE DATABASE echoboard_db;
```
 
Remember the password of the `postgres` user set during PostgreSQL installation. Keep port `5432`.
 
### Step 4: Configure the server
 
```bash
copy server\.env.example server\.env        # Windows PowerShell or cmd
# cp server/.env.example server/.env        # macOS or Linux
```
 
Open `server/.env` and set at least:
 
* `DB_PASSWORD` to your PostgreSQL password
* `JWT_SECRET` and `HMAC_SECRET` to two **different** random strings of at least 32 characters
 
Generate secrets with:
 
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
 
Run it twice and use one result for each secret. Never commit `server/.env`.
 
Leave `SMTP_*` and `BREVO_API_KEY` empty to use the **console OTP fallback**: verification codes are printed in the server terminal.
 
### Step 5: Build the tables and seed data
 
```bash
npm run db:reset
```
 
This rebuilds all 18 tables from the models and seeds departments, buildings and demo accounts. A summary of row counts is printed.
 
### Step 6: Start the application
 
```bash
npm run dev
```
 
| Service | Address |
| --- | --- |
| Client (React) | http://localhost:5173 |
| Server (Express) | http://localhost:5000 |
| Health check | http://localhost:5000/api/health |
 
If PowerShell blocks npm scripts, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use Command Prompt or Git Bash. If a port is busy, change `PORT` in `server/.env` and the proxy target in `client/vite.config.js`.
 
---
 
## 16. Environment Variables
 
### Server (`server/.env`)
 
| Variable | Required | Default | Meaning |
| --- | :---: | --- | --- |
| `PORT` | No | `5000` | API port |
| `DATABASE_URL` | No | empty | Full connection string. If set, the `DB_*` values are not required |
| `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT` | Yes (without `DATABASE_URL`) | none | PostgreSQL connection (`DB_NAME=echoboard_db`) |
| `DB_SSL` | No | `false` | Use SSL for hosted databases |
| `JWT_SECRET` | Yes | none | Token signing secret, 32 or more characters |
| `HMAC_SECRET` | Yes | none | Pseudonym secret, 32 or more characters, different from `JWT_SECRET` |
| `CLIENT_ORIGIN` | No | `http://localhost:5173` | Comma separated allowed browser origins (REST and Socket.io) |
| `AUTH_RATE_LIMIT_MAX` | No | `100` | Auth requests per 15 minutes per IP |
| `MIN_GROUP_SIZE` | No | `5` | Smallest group shown in any breakdown |
| `CLUSTER_THRESHOLD` | No | `0.35` | Cosine similarity needed to group posts |
| `EDIT_WINDOW_MINUTES` | No | `10` | Edit and delete window for posts |
| `POSTS_PER_HOUR` | No | `5` | Posts per pseudonym per hour |
| `DUPLICATE_SIMILARITY` | No | `0.8` | Near-duplicate threshold |
| `GOOGLE_CLIENT_ID` | No | empty | Enables Sign in with Google |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | No | empty | SMTP email (for example Gmail with an app password) |
| `BREVO_API_KEY` | No | empty | Use the Brevo email API instead of SMTP |
| `DEMO_PASSWORD` | No | `Demo@1234` | Password of the seeded demo accounts |
| `NODE_ENV` | No | `development` | `production` blocks `db:reset` |
 
### Client (`client/.env.local`, optional)
 
| Variable | Meaning |
| --- | --- |
| `VITE_API_URL` | API origin when the API is on another host (leave empty in development, Vite proxies `/api` and `/socket.io`) |
| `VITE_SOCKET_URL` | Socket.io origin if different from `VITE_API_URL` |
 
---
 
## 17. Running the Application
 
### Root commands
 
| Command | Purpose |
| --- | --- |
| `npm run dev` | Start client (5173) and server (5000) together |
| `npm run db:reset` | Drop, rebuild and seed the database |
| `npm run db:init` | Create missing tables and seed without dropping |
| `npm run seed` | Re-run the seed only |
 
### Server commands (`npm run <name> --prefix server`)
 
| Command | Purpose |
| --- | --- |
| `dev` | Start with nodemon (auto restart) |
| `start` | Start with Node |
| `mail:check` | Verify SMTP settings without sending |
| `test` | Run the API smoke tests |
 
### Client commands (`npm run <name> --prefix client`)
 
| Command | Purpose |
| --- | --- |
| `dev` | Vite dev server |
| `build` | Production build into `client/dist` |
| `preview` | Preview the production build |
| `lint` | Run oxlint |
| `start` | Serve the built `dist` folder with the small Node server |
 
### Optional: split hosting
 
The client can be deployed to a static host (`client/vercel.json` rewrites all paths to `index.html`) and the API to any Node host with a hosted PostgreSQL. Set `VITE_API_URL` at build time, `CLIENT_ORIGIN` on the API, `DATABASE_URL` and `DB_SSL=true` as needed. Public deployment is optional for this activity because the application is fully demonstrable locally.
 
---
 
## 18. Demo Accounts and Demo Walkthrough
 
### Seeded accounts
 
| Role | Email | Password |
| --- | --- | --- |
| Student | `student@students.au.edu.pk` | `Demo@1234` |
| Moderator | `moderator@au.edu.pk` | `Demo@1234` |
| Admin | `admin@au.edu.pk` | `Demo@1234` |
 
The password comes from `DEMO_PASSWORD`. Change it before any public deployment.
 
### Suggested 5 minute demo
 
1. Open the landing page, read the tagline, hover the top menus, click **Enter EchoBoard**.
2. Browse the feed as a visitor, then press **Post feedback** to show the gate. Type a Gmail address to show guest mode, then a `.edu` address to show student mode. Complete the OTP (read it from the server terminal if SMTP is not configured).
3. Post feedback containing a phone number and show the masked text and the sentiment chip.
4. Vote in a poll in one window while a second window shows the result moving.
5. Open the map, filter by status, click a building and open its issue.
6. On the issue page show the cluster, status stepper and accountability timeline. As admin, change the status and show the bell notification.
7. Open the Staff Console: moderation queue with a ban action, the audit log, then the department by week heatmap and its drill-down, then export the CSV.
8. Close with the cycle: feedback, issue, action, resolution.
 
To produce a similar issue quickly, post two or three feedback items about the same target with similar wording (for example, "AC not working in Lab 3") from different student accounts. The clustering engine groups them into one issue.
 
---
 
## 19. Testing
 
### Automated API smoke tests
 
`server/tests/smoke.test.js` uses Node's built-in test runner against a running server.
 
```bash
# terminal 1
npm run dev
# terminal 2
npm run test --prefix server
```
 
Optional variables: `API_URL` (default `http://localhost:5000`) and `DEMO_PASSWORD`.
 
| # | Test | What it verifies |
| --- | --- | --- |
| 1 | Demo accounts can log in | Authentication for all three roles |
| 2 | Health route | Database connectivity |
| 3 | Email rules | Student, guest, lookalike domain and invalid emails |
| 4 | Role guards | 401 without a token, 403 for wrong roles, 200 for correct roles |
| 5 | Anonymity | The feed never returns author or voter hashes |
| 6 | Masking | Phone numbers and emails are hidden before saving |
| 7 | Moderation hold | A banned word sends the post to `held` |
| 8 | Rate limit | A pseudonym cannot exceed 5 posts per hour |
| 9 | Me too | Counts once per person |
| 10 | One vote per poll | Two parallel vote requests record at most one vote |
| 11 | Guests and visitors cannot vote | 401 without a token |
 
Notes: the tests assume the feed already contains at least one published post and that an open poll exists. The rate limit test uses the demo student account, so rerun it only after an hour or after `npm run db:reset`.
 
### Failure injection flags
 
| Flag | Effect | Proves |
| --- | --- | --- |
| `FORCE_SENTIMENT_FAIL=true` | Sentiment scoring throws | A post still saves as neutral |
| `FORCE_CLUSTER_FAIL=true` | Clustering throws | A post still saves and stays unclustered |
 
### Manual test checklist
 
| Area | Check |
| --- | --- |
| Auth | Student, guest and invalid emails behave correctly. A wrong OTP is blocked after 5 tries. Password reset works. Google sign-in works when configured |
| Gate | Locked actions open the modal and the action resumes after login. A guest sees view-only messages |
| Feedback | Post in 3 clicks or fewer. Masking, sentiment chip, edit and delete countdown, report once, me too once |
| Polls | One vote only. Second window updates within about a second. Hidden poll shows no numbers until closed. Groups under 5 are hidden in the split |
| Map | At least 8 buildings appear. Filters change the pins. Building panel counts match the feed. No coordinates stored with posts |
| Issues | Similar posts form one issue. A status change adds a timeline entry and notifies supporters. Merge and split move posts correctly |
| Staff | Every moderation action appears in the audit log. A banned pseudonym cannot post. Heatmap cells under 5 posts are hidden. CSV opens in Excel and has no identity columns |
| Security | Guest token on a student route gives 403. A student token on a staff route gives 403. Hashes never appear in any response |
| Responsive | No horizontal scroll at 360 px. Menus work by keyboard |
 
---
 
## 20. Technical Challenges and Solutions
 
| Challenge | Solution |
| --- | --- |
| Keeping posts anonymous while still limiting spam and banning abusers | Three separate HMAC hashes, so one hash can rate limit and ban, another counts me-toos, and another enforces one vote per poll, with none linkable to the others |
| Sending notifications without matching author hashes to activity hashes | Notifications are generated when the person asks (bell refresh), using only their own hashes for that single request, with a unique `(recipient_hash, event_key)` so each event notifies once |
| One vote per person even with simultaneous requests | Unique index on `(poll_id, voter_hash)` plus a transaction, so the second request is refused by the database |
| Race conditions in OTP guessing, role changes, merges and clustering | Row locks (`SELECT ... FOR UPDATE`), re-checks inside the transaction, and an in-process keyed lock for the clustering engine and per-author posting |
| Clustering must never block posting | Background execution after the response, full error catching, a `cluster_checked_at` marker and a retry job every 10 minutes |
| Live results without flooding the server | Keyed throttle sends at most one update per second per poll and always sends the latest data |
| Hidden poll results leaking through the API | The server omits all tallies (and the voter count) while a hidden poll is open, so nothing can be read from anywhere |
| Small groups being identifiable | A single `MIN_GROUP_SIZE` rule applied to the heatmap, drill-down, exports, department split and weekly mood |
| Map privacy | Posts store only a building id. Distance for "Issues near me" is computed in the browser |
| Fast feed on large data | Keyset pagination with partial indexes instead of offsets |
| Weeks must match between database and Node | The Sequelize session uses the Node process time zone, and week keys are built from the same Monday rule |
| Spreadsheet formula injection from student text | Cells beginning with formula characters are prefixed so Excel cannot execute them |
| Leaflet plugin needs a global `L` | `leafletGlobal.js` sets `window.L` before the cluster plugin loads |
| React 19 compatibility with the map library | Used `react-leaflet 5`, the version that matches React 19 |
| Moving from raw SQL to an ORM | All queries were rewritten with Sequelize models, associations and transactions while keeping the same API responses |
| Expired tokens in the middle of an action | The API client dispatches a session expired event and the gate reopens on the login step |
 
---
 
## 21. Known Limitations
 
* Pattern based masking cannot catch every personal name. The interface says so.
* Sentiment uses a word list, so sarcasm and mixed languages (for example Roman Urdu) are scored weakly. The star rating carries more weight for that reason.
* Clustering uses keyword similarity, not meaning, so unrelated wording about the same problem may not group. Moderators can merge and split manually.
* Cron jobs, the clustering lock and Socket.io live in a single Node process. Running several API instances would need a shared lock and a Socket.io adapter.
* The notification bell polls every 30 seconds instead of using push.
* PDF export uses built-in fonts, so non-Latin text appears as question marks. CSV keeps all text.
* Campus building coordinates are seeded values. Replace them with real coordinates (see `server/src/db/osmBuildings.js`) for a real campus.
* The automated tests cover the API only. There are no browser or component tests yet.
 
---
 
## 22. Future Improvements
 
* Dark mode and a high contrast theme using the existing colour tokens
* Heat layer on the map and a building polygon choropleth
* Rating scale and emoji reaction polls, plus poll topic suggestions voted by students
* Resolution verification (supporters confirm whether a fix worked) and an issue impact score
* Department scorecard and spike alerts for sudden negative feedback
* Weekly digest email to department heads
* Campus Mood of the Day, Ask Anything Q&A, Idea Board and Kudos Wall
* Roman Urdu and Urdu language support for banned words and sentiment
* Embedding based clustering for meaning level grouping
* Redis adapter for Socket.io and shared locks for horizontal scaling
* Component and end-to-end tests (Vitest, Playwright)
* Web push notifications
 
---
 
## 23. CCA Requirement Mapping
 
| CCA requirement | Marks | Where it is satisfied |
| --- | :---: | --- |
| Task 1: problem, users, features, admin needs, technology justification | 3 | Sections 2, 3, 4, 5 and 11 |
| Frontend and SPA | 4 | React 19 SPA with 65 components, 25 pages, hooks, context, routing, forms with validation, search, filters and responsive design (sections 4 and 14) |
| Backend and server-side | 4 | Express REST API with 14 route modules, business logic utilities, zod validation, a central error format, jobs and Socket.io (sections 6 and 13) |
| Database design and integration | 3 | PostgreSQL with 18 related tables, constraints, indexes, transactions and the Sequelize ORM (section 8) |
| Authentication, authorization and security | 2 | OTP verification, JWT, bcrypt, three role levels, server side role checks, Helmet, CORS, rate limits, masking and anonymity hashes (sections 9 and 10) |
| Administrative panel | 3 | Staff Console with moderation, audit log, analytics dashboard and heatmap, user and role management, poll management, exports and issue management (section 11) |
| External services and integration | 1 | Google sign-in, SMTP or Brevo email, OpenStreetMap with Leaflet, Socket.io, sentiment analysis, PDF generation (section 12) |
| Collaboration, testing, documentation and viva | 5 | Sections 19, 20, 24, 25 and 26, plus the project report |
 
---
 
## 24. Project Statistics
 
| Metric | Value |
| --- | --- |
| Total source lines (server and client) | About 31,000 |
| Database tables | 18 |
| Server route modules | 14 |
| Server utility modules | 19 |
| REST endpoints | About 85 |
| Socket.io events | 3 (`poll:join`, `poll:leave`, `poll:update`) |
| Scheduled jobs | 2 (poll status every minute, clustering retry every 10 minutes) |
| React components | 65 |
| React pages | 25 (19 public and account pages, 6 staff pages) |
| Client library files and custom hooks | 46 files, 24 hooks |
| Automated API tests | 11 |
| Seeded data | 6 departments, 9 buildings, 3 demo accounts |
| Roles | 4 (guest, student, moderator, admin) |
| Cost of tools and services | Zero |
 
---
 
## 25. Team and Collaboration
 
| Name | Registration No. | Responsibilities |
| --- | --- | --- |
| Sana Fatima | 245207 | _Add the areas you owned, for example backend, database, frontend, testing_ |
| _Team member 2_ | _Reg. No._ | _Responsibilities_ |
| _Team member 3_ | _Reg. No._ | _Responsibilities_ |
 
Collaboration approach (edit to match what the team actually did):
 
* Work was planned in modules and built in short, focused blocks, one module per block.
* Each finished block was checked against a "done when" test before moving on, and committed with the block name.
* Shared conventions kept the code consistent: one route file per module, one page file per screen, the same error shape, and the same validation pattern in every route.
* Code review and pair debugging were used for security sensitive parts such as anonymity hashes, voting and role guards.
 
---
 
## 26. Screenshots
 
Add screenshots to a `docs/screenshots/` folder and keep the file names below, so the report and this README stay in sync.
 
| Screen | File |
| --- | --- |
| Landing page | `docs/screenshots/01-landing.png` |
| Home overview | `docs/screenshots/02-home.png` |
| Gate modal (email hint and OTP) | `docs/screenshots/03-gate.png` |
| Feedback feed | `docs/screenshots/04-feed.png` |
| Post form with masking | `docs/screenshots/05-post-form.png` |
| Polls with live results | `docs/screenshots/06-polls.png` |
| Campus map and building panel | `docs/screenshots/07-map.png` |
| Issue detail with timeline | `docs/screenshots/08-issue.png` |
| Moderation queue | `docs/screenshots/09-moderation.png` |
| Analytics dashboard and heatmap | `docs/screenshots/10-analytics.png` |
| Users and roles | `docs/screenshots/11-users.png` |
| Audit log | `docs/screenshots/12-audit.png` |
 
Example of embedding once the files exist:
 
```markdown
![Analytics dashboard](docs/screenshots/10-analytics.png)
```
 
---
 
## License
 
Developed for academic purposes as part of the Full Stack Development (CS301L) Complex Computing Activity at Air University, Aerospace and Aviation Campus, Kamra.
