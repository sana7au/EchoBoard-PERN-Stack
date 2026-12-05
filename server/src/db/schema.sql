-- EchoBoard schema
-- Group A: Accounts and campus (H2)
-- The reset script drops and recreates the public schema first, so this file only creates.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------
-- departments
-- ---------------------------------------------------------------
CREATE TABLE departments (
  id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code  VARCHAR(10)  NOT NULL UNIQUE,
  name  VARCHAR(120) NOT NULL
);

-- ---------------------------------------------------------------
-- users
-- Role is limited to guest, student, moderator, admin.
-- Email is unique and always stored in lowercase.
-- ---------------------------------------------------------------
CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          VARCHAR(255) NOT NULL UNIQUE,
  password_hash  TEXT         NOT NULL,
  google_sub     TEXT UNIQUE,
  password_changed_at TIMESTAMPTZ,
  role           VARCHAR(20)  NOT NULL DEFAULT 'guest',
  department_id  UUID REFERENCES departments(id) ON DELETE SET NULL,
  is_verified    BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT users_role_check CHECK (role IN ('guest', 'student', 'moderator', 'admin')),
  CONSTRAINT users_email_lowercase_check CHECK (email = LOWER(email))
);

CREATE INDEX idx_users_department ON users (department_id);
CREATE INDEX idx_users_role ON users (role);

-- ---------------------------------------------------------------
-- otp_codes
-- Code is stored hashed. 10 minute expiry and 5 attempts are enforced in the API.
-- Deleting a user removes their OTP rows (account deletion rule).
-- ---------------------------------------------------------------
CREATE TABLE otp_codes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   TEXT        NOT NULL,
  purpose     VARCHAR(20) NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INTEGER     NOT NULL DEFAULT 0,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT otp_purpose_check CHECK (purpose IN ('register', 'login', 'upgrade', 'reset')),
  CONSTRAINT otp_attempts_check CHECK (attempts >= 0)
);

CREATE INDEX idx_otp_user_purpose ON otp_codes (user_id, purpose, created_at DESC);

-- ---------------------------------------------------------------
-- buildings
-- Center point of each building (plain latitude and longitude, no PostGIS).
-- ---------------------------------------------------------------
CREATE TABLE buildings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code           VARCHAR(20)  NOT NULL UNIQUE,
  name           VARCHAR(150) NOT NULL,
  latitude       DOUBLE PRECISION NOT NULL,
  longitude      DOUBLE PRECISION NOT NULL,
  department_id  UUID REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT buildings_lat_check CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT buildings_lng_check CHECK (longitude BETWEEN -180 AND 180)
);

CREATE INDEX idx_buildings_department ON buildings (department_id);

-- ---------------------------------------------------------------
-- banned_pseudonyms
-- Primary key on author_hash. The person behind the hash is never known.
-- If the staff member is later deleted, the ban stays (banned_by becomes NULL).
-- ---------------------------------------------------------------
CREATE TABLE banned_pseudonyms (
  author_hash  TEXT PRIMARY KEY,
  reason       TEXT,
  banned_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  banned_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------
-- Group B: Feedback (H7)
-- ---------------------------------------------------------------

-- posts
-- No user_id column at all: only the one-way author_hash.
-- cluster_id has no foreign key yet. H25 adds it once the clusters table exists.
-- Status 'deleted' is a soft delete so deleted posts still count toward the hourly limit.
CREATE TABLE posts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_hash      TEXT        NOT NULL,
  category         VARCHAR(20) NOT NULL,
  target           VARCHAR(100) NOT NULL,
  rating           SMALLINT    NOT NULL,
  content          TEXT        NOT NULL,
  sentiment_label  VARCHAR(10) NOT NULL DEFAULT 'neutral',
  sentiment_score  DOUBLE PRECISION NOT NULL DEFAULT 0,
  status           VARCHAR(10) NOT NULL DEFAULT 'published',
  hold_reason      TEXT,
  department_id    UUID REFERENCES departments(id) ON DELETE SET NULL,
  building_id      UUID REFERENCES buildings(id) ON DELETE SET NULL,
  floor            VARCHAR(20),
  room             VARCHAR(30),
  cluster_id       UUID,
  editable_until   TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT posts_category_check CHECK (category IN ('course', 'facility', 'event', 'faculty', 'other')),
  CONSTRAINT posts_rating_check CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT posts_content_length_check CHECK (CHAR_LENGTH(content) <= 1000),
  CONSTRAINT posts_status_check CHECK (status IN ('published', 'held', 'rejected', 'deleted')),
  CONSTRAINT posts_sentiment_check CHECK (sentiment_label IN ('positive', 'neutral', 'negative'))
);

-- post_votes: one me-too per person per post (primary key)
CREATE TABLE post_votes (
  post_id        UUID        NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  activity_hash  TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, activity_hash)
);

-- post_reports: one report per person per post
CREATE TABLE post_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id        UUID        NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_hash  TEXT        NOT NULL,
  reason         TEXT        NOT NULL,
  status         VARCHAR(10) NOT NULL DEFAULT 'open',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT post_reports_unique UNIQUE (post_id, reporter_hash),
  CONSTRAINT post_reports_status_check CHECK (status IN ('open', 'actioned', 'dismissed')),
  CONSTRAINT post_reports_reason_length_check CHECK (CHAR_LENGTH(reason) <= 500)
);

-- Indexes (plan Section 7.4)
CREATE INDEX idx_posts_feed ON posts (created_at DESC, id DESC);
CREATE INDEX idx_posts_status_created ON posts (status, created_at);
CREATE INDEX idx_posts_department_created ON posts (department_id, created_at);
CREATE INDEX idx_posts_building ON posts (building_id);
CREATE INDEX idx_posts_cluster ON posts (cluster_id);
CREATE INDEX idx_posts_author_created ON posts (author_hash, created_at);
CREATE INDEX idx_posts_content_trgm ON posts USING gin (content gin_trgm_ops);
CREATE INDEX idx_post_reports_post ON post_reports (post_id);

-- H9: feed indexes (published rows only, so held and deleted posts never slow the public feed)
CREATE INDEX IF NOT EXISTS idx_posts_pub_feed ON posts (created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_pub_category ON posts (category, created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_pub_sentiment ON posts (sentiment_label, created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_pub_building ON posts (building_id, created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_target_trgm ON posts USING gin (target gin_trgm_ops);

-- ---------------------------------------------------------------
-- Group D: Polls (H13)
-- polls: opens_at lets a poll start later (the Upcoming tab). status is kept in step by the cron job,
--        and the API also works it out from the dates, so a poll never looks open after its closing time.
-- target_type / target_id: campus (no id), department (departments.id), facility (buildings.id),
--        course (a course code such as CS-332).
-- created_by: set to NULL if the staff account is deleted, so the poll stays.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS polls (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question     VARCHAR(200) NOT NULL,
  poll_type    VARCHAR(10)  NOT NULL DEFAULT 'single',
  target_type  VARCHAR(12)  NOT NULL DEFAULT 'campus',
  target_id    TEXT,
  show_live    BOOLEAN      NOT NULL DEFAULT TRUE,
  status       VARCHAR(10)  NOT NULL DEFAULT 'open',
  opens_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  closes_at    TIMESTAMPTZ  NOT NULL,
  created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT polls_question_length_check CHECK (CHAR_LENGTH(question) >= 5),
  CONSTRAINT polls_type_check CHECK (poll_type IN ('single', 'multiple')),
  CONSTRAINT polls_target_type_check CHECK (target_type IN ('campus', 'department', 'course', 'facility')),
  CONSTRAINT polls_target_id_check CHECK (
    (target_type = 'campus' AND target_id IS NULL) OR (target_type <> 'campus' AND target_id IS NOT NULL)
  ),
  CONSTRAINT polls_status_check CHECK (status IN ('upcoming', 'open', 'closed')),
  CONSTRAINT polls_window_check CHECK (closes_at > opens_at)
);

-- poll_options: 2 to 6 per poll. The API checks the minimum of 2, the table stops a 7th option.
CREATE TABLE IF NOT EXISTS poll_options (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id      UUID         NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  option_text  VARCHAR(100) NOT NULL,
  position     SMALLINT     NOT NULL,
  CONSTRAINT poll_options_position_check CHECK (position BETWEEN 0 AND 5),
  CONSTRAINT poll_options_position_unique UNIQUE (poll_id, position)
);

-- poll_votes: one vote per person per poll. voter_hash is different for every poll (H14).
-- The unique constraint also blocks a second vote from two requests at the same moment.
CREATE TABLE IF NOT EXISTS poll_votes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id              UUID        NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  voter_hash           TEXT        NOT NULL,
  voter_department_id  UUID REFERENCES departments(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT poll_votes_one_per_person UNIQUE (poll_id, voter_hash)
);

-- poll_vote_options: the option(s) a vote chose (several for a multiple choice poll)
CREATE TABLE IF NOT EXISTS poll_vote_options (
  vote_id    UUID NOT NULL REFERENCES poll_votes(id) ON DELETE CASCADE,
  option_id  UUID NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
  PRIMARY KEY (vote_id, option_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_polls_status_closes ON polls (status, closes_at);
CREATE INDEX IF NOT EXISTS idx_polls_closes ON polls (closes_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_poll_options_text_unique ON poll_options (poll_id, LOWER(option_text));
CREATE INDEX IF NOT EXISTS idx_poll_vote_options_option ON poll_vote_options (option_id);


-- ---------------------------------------------------------------
-- Group E: Audit (H18)
-- audit_logs: every staff action. It never stores an author (no author_hash, no user of a post).
-- actor_id is set to NULL if the staff account is deleted, so the history stays.
-- details holds only safe context such as the target, the category and the staff member's reason.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  action       VARCHAR(30) NOT NULL,
  entity_type  VARCHAR(20) NOT NULL,
  entity_id    UUID,
  details      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT audit_entity_type_check CHECK (entity_type IN ('post', 'issue', 'poll', 'user'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs (entity_type, created_at DESC);

-- Open reports only, so the Reported tab stays fast
CREATE INDEX IF NOT EXISTS idx_post_reports_open ON post_reports (post_id) WHERE status = 'open';


-- Map (H20): the visible-bounds request filters buildings by a latitude and longitude box
CREATE INDEX IF NOT EXISTS idx_buildings_location ON buildings (latitude, longitude);


-- ---------------------------------------------------------------
-- Group C: Issues and accountability (H25)
-- clusters: one row per issue (similar posts grouped together).
--   target is the target of the first post, used to find candidates. building_id and department_id come
--   from the first post that has them. report_count and avg_sentiment are recalculated from the posts.
-- cluster_votes: one me-too per person per issue (primary key). Stored by activity hash, never by user id.
-- cluster_status_history: feeds the accountability timeline. The first row has old_status NULL.
-- official_responses: public replies from an admin.
-- notifications: addressed by activity hash, not by user id.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clusters (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title              VARCHAR(150) NOT NULL,
  category           VARCHAR(20)  NOT NULL,
  target             VARCHAR(100) NOT NULL,
  status             VARCHAR(15)  NOT NULL DEFAULT 'open',
  department_id      UUID REFERENCES departments(id) ON DELETE SET NULL,
  building_id        UUID REFERENCES buildings(id) ON DELETE SET NULL,
  report_count       INTEGER      NOT NULL DEFAULT 0,
  avg_sentiment      DOUBLE PRECISION NOT NULL DEFAULT 0,
  first_reported_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT clusters_category_check CHECK (category IN ('course', 'facility', 'event', 'faculty', 'other')),
  CONSTRAINT clusters_status_check CHECK (status IN ('open', 'acknowledged', 'in_progress', 'resolved')),
  CONSTRAINT clusters_report_count_check CHECK (report_count >= 0)
);

CREATE TABLE IF NOT EXISTS cluster_votes (
  cluster_id     UUID        NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,
  activity_hash  TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (cluster_id, activity_hash)
);

CREATE TABLE IF NOT EXISTS cluster_status_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_id  UUID        NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,
  old_status  VARCHAR(15),
  new_status  VARCHAR(15) NOT NULL,
  note        TEXT,
  changed_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT history_old_status_check CHECK (old_status IS NULL OR old_status IN ('open', 'acknowledged', 'in_progress', 'resolved')),
  CONSTRAINT history_new_status_check CHECK (new_status IN ('open', 'acknowledged', 'in_progress', 'resolved'))
);

CREATE TABLE IF NOT EXISTS official_responses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_id  UUID        NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,
  admin_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  body        TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT responses_body_length_check CHECK (CHAR_LENGTH(body) BETWEEN 1 AND 2000)
);

-- event_key says which event a notification is about ('status:<history id>' or 'response:<response id>').
-- Together with the recipient it is unique, so the same event never creates two notifications for one person.
CREATE TABLE IF NOT EXISTS notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_hash  TEXT         NOT NULL,
  event_key       TEXT         NOT NULL,
  title           VARCHAR(150) NOT NULL,
  message         TEXT         NOT NULL,
  link            VARCHAR(200),
  is_read         BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT notifications_event_unique UNIQUE (recipient_hash, event_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON notifications (recipient_hash, created_at DESC);

-- posts get their link to an issue (the column was created in H7 without a foreign key).
-- cluster_checked_at says "the clustering step has looked at this post". The retry job only picks up posts
-- where it is still NULL, so a post that was checked and has no match is not checked again every 10 minutes.
ALTER TABLE posts ADD CONSTRAINT posts_cluster_fk FOREIGN KEY (cluster_id) REFERENCES clusters(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cluster_checked_at TIMESTAMPTZ;

-- Indexes (plan Section 7.4)
CREATE INDEX IF NOT EXISTS idx_clusters_status_updated ON clusters (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_clusters_building ON clusters (building_id);
CREATE INDEX IF NOT EXISTS idx_clusters_target ON clusters (LOWER(target));
CREATE INDEX IF NOT EXISTS idx_history_cluster ON cluster_status_history (cluster_id, changed_at);
CREATE INDEX IF NOT EXISTS idx_responses_cluster ON official_responses (cluster_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications (recipient_hash, is_read);
CREATE INDEX IF NOT EXISTS idx_posts_unchecked ON posts (created_at)
  WHERE status = 'published' AND cluster_id IS NULL AND cluster_checked_at IS NULL;