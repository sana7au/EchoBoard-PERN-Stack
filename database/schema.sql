-- =====================================================================
-- EchoBoard database schema (PostgreSQL 14 or newer)
-- 18 tables, 14 enum types, primary keys, foreign keys, unique constraints and indexes.
-- Generated from the project's Sequelize models (server/src/db/models.js), so it matches the app exactly.
-- Contains structure only: no data. Base data (departments, buildings, demo accounts) comes from "npm run seed".
--
-- How to use on an EMPTY database (for example a new database called echoboard_db):
--   psql -U postgres -d echoboard_db -f database/schema.sql
-- or open this file in pgAdmin's Query Tool and run it.
--
-- Notes:
--   * No PostgreSQL extension is required.
--   * IDs are UUIDs created by the application (no database default is needed).
--   * Do not run this on a database that already has the tables. To rebuild a development
--     database from the models instead, use: npm run db:reset
-- =====================================================================

-- Dumped from database version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)

CREATE TYPE public.enum_audit_logs_entity_type AS ENUM (
    'post',
    'issue',
    'poll',
    'user'
);

CREATE TYPE public.enum_cluster_status_history_new_status AS ENUM (
    'open',
    'acknowledged',
    'in_progress',
    'resolved'
);

CREATE TYPE public.enum_cluster_status_history_old_status AS ENUM (
    'open',
    'acknowledged',
    'in_progress',
    'resolved'
);

CREATE TYPE public.enum_clusters_category AS ENUM (
    'course',
    'facility',
    'event',
    'faculty',
    'other'
);

CREATE TYPE public.enum_clusters_status AS ENUM (
    'open',
    'acknowledged',
    'in_progress',
    'resolved'
);

CREATE TYPE public.enum_otp_codes_purpose AS ENUM (
    'register',
    'login',
    'upgrade',
    'reset'
);

CREATE TYPE public.enum_polls_poll_type AS ENUM (
    'single',
    'multiple'
);

CREATE TYPE public.enum_polls_status AS ENUM (
    'upcoming',
    'open',
    'closed'
);

CREATE TYPE public.enum_polls_target_type AS ENUM (
    'campus',
    'department',
    'course',
    'facility'
);

CREATE TYPE public.enum_post_reports_status AS ENUM (
    'open',
    'actioned',
    'dismissed'
);

CREATE TYPE public.enum_posts_category AS ENUM (
    'course',
    'facility',
    'event',
    'faculty',
    'other'
);

CREATE TYPE public.enum_posts_sentiment_label AS ENUM (
    'positive',
    'neutral',
    'negative'
);

CREATE TYPE public.enum_posts_status AS ENUM (
    'published',
    'held',
    'rejected',
    'deleted'
);

CREATE TYPE public.enum_users_role AS ENUM (
    'guest',
    'student',
    'moderator',
    'admin'
);

CREATE TABLE public.audit_logs (
    id uuid NOT NULL,
    actor_id uuid,
    action character varying(30) NOT NULL,
    entity_type public.enum_audit_logs_entity_type NOT NULL,
    entity_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.banned_pseudonyms (
    author_hash text NOT NULL,
    reason text,
    banned_by uuid,
    banned_at timestamp with time zone NOT NULL
);

CREATE TABLE public.buildings (
    id uuid NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(150) NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    department_id uuid
);

CREATE TABLE public.cluster_status_history (
    id uuid NOT NULL,
    cluster_id uuid NOT NULL,
    old_status public.enum_cluster_status_history_old_status,
    new_status public.enum_cluster_status_history_new_status NOT NULL,
    note text,
    changed_by uuid,
    changed_at timestamp with time zone NOT NULL
);

CREATE TABLE public.cluster_votes (
    cluster_id uuid NOT NULL,
    activity_hash text NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.clusters (
    id uuid NOT NULL,
    title character varying(150) NOT NULL,
    category public.enum_clusters_category NOT NULL,
    target character varying(100) NOT NULL,
    status public.enum_clusters_status DEFAULT 'open'::public.enum_clusters_status NOT NULL,
    department_id uuid,
    building_id uuid,
    report_count integer DEFAULT 0 NOT NULL,
    avg_sentiment double precision DEFAULT '0'::double precision NOT NULL,
    first_reported_at timestamp with time zone NOT NULL,
    last_reported_at timestamp with time zone NOT NULL,
    supporter_count integer DEFAULT 0 NOT NULL,
    acknowledged_at timestamp with time zone,
    resolved_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);

CREATE TABLE public.departments (
    id uuid NOT NULL,
    code character varying(10) NOT NULL,
    name character varying(120) NOT NULL
);

CREATE TABLE public.notifications (
    id uuid NOT NULL,
    recipient_hash text NOT NULL,
    event_key text NOT NULL,
    title character varying(150) NOT NULL,
    message text NOT NULL,
    link character varying(200),
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.official_responses (
    id uuid NOT NULL,
    cluster_id uuid NOT NULL,
    admin_id uuid,
    body text NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.otp_codes (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    code_hash text NOT NULL,
    purpose public.enum_otp_codes_purpose NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.poll_options (
    id uuid NOT NULL,
    poll_id uuid NOT NULL,
    option_text character varying(100) NOT NULL,
    "position" smallint NOT NULL
);

CREATE TABLE public.poll_vote_options (
    vote_id uuid NOT NULL,
    option_id uuid NOT NULL
);

CREATE TABLE public.poll_votes (
    id uuid NOT NULL,
    poll_id uuid NOT NULL,
    voter_hash text NOT NULL,
    voter_department_id uuid,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.polls (
    id uuid NOT NULL,
    question character varying(200) NOT NULL,
    poll_type public.enum_polls_poll_type DEFAULT 'single'::public.enum_polls_poll_type NOT NULL,
    target_type public.enum_polls_target_type DEFAULT 'campus'::public.enum_polls_target_type NOT NULL,
    target_id text,
    show_live boolean DEFAULT true NOT NULL,
    status public.enum_polls_status DEFAULT 'open'::public.enum_polls_status NOT NULL,
    opens_at timestamp with time zone NOT NULL,
    closes_at timestamp with time zone NOT NULL,
    created_by uuid,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.post_reports (
    id uuid NOT NULL,
    post_id uuid NOT NULL,
    reporter_hash text NOT NULL,
    reason text NOT NULL,
    status public.enum_post_reports_status DEFAULT 'open'::public.enum_post_reports_status NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.post_votes (
    post_id uuid NOT NULL,
    activity_hash text NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.posts (
    id uuid NOT NULL,
    author_hash text NOT NULL,
    category public.enum_posts_category NOT NULL,
    target character varying(100) NOT NULL,
    rating smallint NOT NULL,
    content text NOT NULL,
    sentiment_label public.enum_posts_sentiment_label DEFAULT 'neutral'::public.enum_posts_sentiment_label NOT NULL,
    sentiment_score double precision DEFAULT '0'::double precision NOT NULL,
    status public.enum_posts_status DEFAULT 'published'::public.enum_posts_status NOT NULL,
    hold_reason text,
    department_id uuid,
    building_id uuid,
    floor character varying(20),
    room character varying(30),
    cluster_id uuid,
    cluster_checked_at timestamp with time zone,
    upvote_count integer DEFAULT 0 NOT NULL,
    editable_until timestamp with time zone NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE TABLE public.users (
    id uuid NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    google_sub text,
    password_changed_at timestamp with time zone,
    role public.enum_users_role DEFAULT 'guest'::public.enum_users_role NOT NULL,
    department_id uuid,
    is_verified boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone NOT NULL
);

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.banned_pseudonyms
    ADD CONSTRAINT banned_pseudonyms_pkey PRIMARY KEY (author_hash);

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_code_key UNIQUE (code);

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cluster_status_history
    ADD CONSTRAINT cluster_status_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cluster_votes
    ADD CONSTRAINT cluster_votes_pkey PRIMARY KEY (cluster_id, activity_hash);

ALTER TABLE ONLY public.clusters
    ADD CONSTRAINT clusters_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_code_key UNIQUE (code);

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.official_responses
    ADD CONSTRAINT official_responses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.otp_codes
    ADD CONSTRAINT otp_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.poll_options
    ADD CONSTRAINT poll_options_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.poll_vote_options
    ADD CONSTRAINT poll_vote_options_pkey PRIMARY KEY (vote_id, option_id);

ALTER TABLE ONLY public.poll_votes
    ADD CONSTRAINT poll_votes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.polls
    ADD CONSTRAINT polls_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.post_reports
    ADD CONSTRAINT post_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.post_votes
    ADD CONSTRAINT post_votes_pkey PRIMARY KEY (post_id, activity_hash);

ALTER TABLE ONLY public.posts
    ADD CONSTRAINT posts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_google_sub_key UNIQUE (google_sub);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

CREATE INDEX audit_logs_created_at_id ON public.audit_logs USING btree (created_at DESC, id DESC);

CREATE INDEX audit_logs_entity_type_created_at ON public.audit_logs USING btree (entity_type, created_at);

CREATE INDEX buildings_department_id ON public.buildings USING btree (department_id);

CREATE INDEX buildings_latitude_longitude ON public.buildings USING btree (latitude, longitude);

CREATE INDEX cluster_status_history_cluster_id_changed_at ON public.cluster_status_history USING btree (cluster_id, changed_at);

CREATE INDEX clusters_building_id ON public.clusters USING btree (building_id);

CREATE INDEX clusters_department_id ON public.clusters USING btree (department_id);

CREATE INDEX clusters_status_updated_at ON public.clusters USING btree (status, updated_at);

CREATE INDEX clusters_target ON public.clusters USING btree (target);

CREATE INDEX idx_posts_pub_feed ON public.posts USING btree (created_at DESC, id DESC) WHERE (status = 'published'::public.enum_posts_status);

CREATE INDEX idx_posts_pub_top ON public.posts USING btree (upvote_count DESC, created_at DESC, id DESC) WHERE (status = 'published'::public.enum_posts_status);

CREATE INDEX notifications_recipient_hash_created_at ON public.notifications USING btree (recipient_hash, created_at);

CREATE UNIQUE INDEX notifications_recipient_hash_event_key ON public.notifications USING btree (recipient_hash, event_key);

CREATE INDEX notifications_recipient_hash_is_read ON public.notifications USING btree (recipient_hash, is_read);

CREATE INDEX official_responses_cluster_id_created_at ON public.official_responses USING btree (cluster_id, created_at);

CREATE INDEX otp_codes_user_id_purpose_created_at ON public.otp_codes USING btree (user_id, purpose, created_at);

CREATE UNIQUE INDEX poll_options_poll_id_position ON public.poll_options USING btree (poll_id, "position");

CREATE INDEX poll_vote_options_option_id ON public.poll_vote_options USING btree (option_id);

CREATE UNIQUE INDEX poll_votes_one_per_person ON public.poll_votes USING btree (poll_id, voter_hash);

CREATE INDEX polls_closes_at ON public.polls USING btree (closes_at);

CREATE INDEX polls_status_closes_at ON public.polls USING btree (status, closes_at);

CREATE INDEX post_reports_post_id ON public.post_reports USING btree (post_id);

CREATE UNIQUE INDEX post_reports_post_id_reporter_hash ON public.post_reports USING btree (post_id, reporter_hash);

CREATE INDEX posts_author_hash_created_at ON public.posts USING btree (author_hash, created_at);

CREATE INDEX posts_building_id ON public.posts USING btree (building_id);

CREATE INDEX posts_cluster_id ON public.posts USING btree (cluster_id);

CREATE INDEX posts_created_at_id ON public.posts USING btree (created_at DESC, id DESC);

CREATE INDEX posts_department_id_created_at ON public.posts USING btree (department_id, created_at);

CREATE INDEX posts_status_created_at ON public.posts USING btree (status, created_at);

CREATE INDEX users_department_id ON public.users USING btree (department_id);

CREATE INDEX users_role ON public.users USING btree (role);

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.banned_pseudonyms
    ADD CONSTRAINT banned_pseudonyms_banned_by_fkey FOREIGN KEY (banned_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cluster_status_history
    ADD CONSTRAINT cluster_status_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cluster_status_history
    ADD CONSTRAINT cluster_status_history_cluster_id_fkey FOREIGN KEY (cluster_id) REFERENCES public.clusters(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.cluster_votes
    ADD CONSTRAINT cluster_votes_cluster_id_fkey FOREIGN KEY (cluster_id) REFERENCES public.clusters(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.clusters
    ADD CONSTRAINT clusters_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.clusters
    ADD CONSTRAINT clusters_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.official_responses
    ADD CONSTRAINT official_responses_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.official_responses
    ADD CONSTRAINT official_responses_cluster_id_fkey FOREIGN KEY (cluster_id) REFERENCES public.clusters(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.otp_codes
    ADD CONSTRAINT otp_codes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.poll_options
    ADD CONSTRAINT poll_options_poll_id_fkey FOREIGN KEY (poll_id) REFERENCES public.polls(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.poll_vote_options
    ADD CONSTRAINT poll_vote_options_option_id_fkey FOREIGN KEY (option_id) REFERENCES public.poll_options(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.poll_vote_options
    ADD CONSTRAINT poll_vote_options_vote_id_fkey FOREIGN KEY (vote_id) REFERENCES public.poll_votes(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.poll_votes
    ADD CONSTRAINT poll_votes_poll_id_fkey FOREIGN KEY (poll_id) REFERENCES public.polls(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.poll_votes
    ADD CONSTRAINT poll_votes_voter_department_id_fkey FOREIGN KEY (voter_department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.polls
    ADD CONSTRAINT polls_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.post_reports
    ADD CONSTRAINT post_reports_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.posts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.post_votes
    ADD CONSTRAINT post_votes_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.posts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.posts
    ADD CONSTRAINT posts_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.posts
    ADD CONSTRAINT posts_cluster_id_fkey FOREIGN KEY (cluster_id) REFERENCES public.clusters(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.posts
    ADD CONSTRAINT posts_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;
