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