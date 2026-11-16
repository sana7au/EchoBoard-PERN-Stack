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
  CONSTRAINT otp_purpose_check CHECK (purpose IN ('register', 'login', 'upgrade')),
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