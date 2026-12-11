import { DataTypes } from 'sequelize'
import sequelize from './sequelize.js'

// ---------------------------------------------------------------
// EchoBoard data models (Sequelize ORM, PostgreSQL)
//
// Every attribute has the same name as its column, so a model row has the same keys the routes already use.
// IDs are UUIDs made by the app. Dates use the app clock (DataTypes.NOW).
// Privacy rules are kept in the structure itself:
//   - Post has NO user_id, only the one-way author_hash.
//   - votes, reports and notifications are stored under hashes, never under a user id.
// ---------------------------------------------------------------

const id = () => ({ type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true })
const createdAt = () => ({ type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW })

const ROLES = ['guest', 'student', 'moderator', 'admin']
const CATEGORIES = ['course', 'facility', 'event', 'faculty', 'other']
const SENTIMENTS = ['positive', 'neutral', 'negative']
const POST_STATUSES = ['published', 'held', 'rejected', 'deleted']
const ISSUE_STATUSES = ['open', 'acknowledged', 'in_progress', 'resolved']

// ---------------- Group A: accounts and campus ----------------
export const Department = sequelize.define('departments', {
  id: id(),
  code: { type: DataTypes.STRING(10), allowNull: false, unique: true },
  name: { type: DataTypes.STRING(120), allowNull: false }
})

export const User = sequelize.define(
  'users',
  {
    id: id(),
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      // Email is always stored in lowercase
      set(value) {
        this.setDataValue('email', String(value).trim().toLowerCase())
      }
    },
    password_hash: { type: DataTypes.TEXT, allowNull: false },
    google_sub: { type: DataTypes.TEXT, unique: true },
    password_changed_at: { type: DataTypes.DATE },
    role: { type: DataTypes.ENUM(...ROLES), allowNull: false, defaultValue: 'guest' },
    department_id: { type: DataTypes.UUID, references: { model: 'departments', key: 'id' }, onDelete: 'SET NULL' },
    is_verified: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: createdAt()
  },
  { indexes: [{ fields: ['department_id'] }, { fields: ['role'] }] }
)

export const OtpCode = sequelize.define(
  'otp_codes',
  {
    id: id(),
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE'
    },
    code_hash: { type: DataTypes.TEXT, allowNull: false },
    purpose: { type: DataTypes.ENUM('register', 'login', 'upgrade', 'reset'), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { min: 0 } },
    used_at: { type: DataTypes.DATE },
    created_at: createdAt()
  },
  { indexes: [{ fields: ['user_id', 'purpose', 'created_at'] }] }
)

export const Building = sequelize.define(
  'buildings',
  {
    id: id(),
    code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(150), allowNull: false },
    latitude: { type: DataTypes.DOUBLE, allowNull: false, validate: { min: -90, max: 90 } },
    longitude: { type: DataTypes.DOUBLE, allowNull: false, validate: { min: -180, max: 180 } },
    department_id: { type: DataTypes.UUID, references: { model: 'departments', key: 'id' }, onDelete: 'SET NULL' }
  },
  { indexes: [{ fields: ['department_id'] }, { fields: ['latitude', 'longitude'] }] }
)

export const BannedPseudonym = sequelize.define('banned_pseudonyms', {
  author_hash: { type: DataTypes.TEXT, primaryKey: true },
  reason: { type: DataTypes.TEXT },
  banned_by: { type: DataTypes.UUID, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  banned_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
})

// ---------------- Group C: issues (defined before posts, because posts point at clusters) ----------------
export const Cluster = sequelize.define(
  'clusters',
  {
    id: id(),
    title: { type: DataTypes.STRING(150), allowNull: false },
    category: { type: DataTypes.ENUM(...CATEGORIES), allowNull: false },
    target: { type: DataTypes.STRING(100), allowNull: false },
    status: { type: DataTypes.ENUM(...ISSUE_STATUSES), allowNull: false, defaultValue: 'open' },
    department_id: { type: DataTypes.UUID, references: { model: 'departments', key: 'id' }, onDelete: 'SET NULL' },
    building_id: { type: DataTypes.UUID, references: { model: 'buildings', key: 'id' }, onDelete: 'SET NULL' },
    // Numbers kept in step with the published posts by refreshClusterStats (utils/clusterPost.js)
    report_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { min: 0 } },
    avg_sentiment: { type: DataTypes.DOUBLE, allowNull: false, defaultValue: 0 },
    first_reported_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    last_reported_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    // Me-too count, the first Acknowledged time and the latest Resolved time (kept by the issue routes)
    supporter_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    acknowledged_at: { type: DataTypes.DATE },
    resolved_at: { type: DataTypes.DATE },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  {
    indexes: [
      { fields: ['status', 'updated_at'] },
      { fields: ['building_id'] },
      { fields: ['target'] },
      { fields: ['department_id'] }
    ]
  }
)

// ---------------- Group B: feedback ----------------
export const Post = sequelize.define(
  'posts',
  {
    id: id(),
    author_hash: { type: DataTypes.TEXT, allowNull: false },
    category: { type: DataTypes.ENUM(...CATEGORIES), allowNull: false },
    target: { type: DataTypes.STRING(100), allowNull: false },
    rating: { type: DataTypes.SMALLINT, allowNull: false, validate: { min: 1, max: 5 } },
    content: { type: DataTypes.TEXT, allowNull: false, validate: { len: [0, 1000] } },
    sentiment_label: { type: DataTypes.ENUM(...SENTIMENTS), allowNull: false, defaultValue: 'neutral' },
    sentiment_score: { type: DataTypes.DOUBLE, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.ENUM(...POST_STATUSES), allowNull: false, defaultValue: 'published' },
    hold_reason: { type: DataTypes.TEXT },
    department_id: { type: DataTypes.UUID, references: { model: 'departments', key: 'id' }, onDelete: 'SET NULL' },
    building_id: { type: DataTypes.UUID, references: { model: 'buildings', key: 'id' }, onDelete: 'SET NULL' },
    floor: { type: DataTypes.STRING(20) },
    room: { type: DataTypes.STRING(30) },
    cluster_id: { type: DataTypes.UUID, references: { model: 'clusters', key: 'id' }, onDelete: 'SET NULL' },
    cluster_checked_at: { type: DataTypes.DATE },
    // Me-too count, kept in step with post_votes inside the upvote transaction (so the feed can sort by it)
    upvote_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    editable_until: { type: DataTypes.DATE, allowNull: false },
    created_at: createdAt()
  },
  {
    indexes: [
      { fields: [{ name: 'created_at', order: 'DESC' }, { name: 'id', order: 'DESC' }] },
      { fields: ['status', 'created_at'] },
      { fields: ['department_id', 'created_at'] },
      { fields: ['building_id'] },
      { fields: ['cluster_id'] },
      { fields: ['author_hash', 'created_at'] },
      {
        name: 'idx_posts_pub_feed',
        fields: [{ name: 'created_at', order: 'DESC' }, { name: 'id', order: 'DESC' }],
        where: { status: 'published' }
      },
      {
        name: 'idx_posts_pub_top',
        fields: [
          { name: 'upvote_count', order: 'DESC' },
          { name: 'created_at', order: 'DESC' },
          { name: 'id', order: 'DESC' }
        ],
        where: { status: 'published' }
      }
    ]
  }
)

export const PostVote = sequelize.define('post_votes', {
  post_id: {
    type: DataTypes.UUID,
    primaryKey: true,
    references: { model: 'posts', key: 'id' },
    onDelete: 'CASCADE'
  },
  activity_hash: { type: DataTypes.TEXT, primaryKey: true },
  created_at: createdAt()
})

export const PostReport = sequelize.define(
  'post_reports',
  {
    id: id(),
    post_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'posts', key: 'id' },
      onDelete: 'CASCADE'
    },
    reporter_hash: { type: DataTypes.TEXT, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false, validate: { len: [1, 500] } },
    status: { type: DataTypes.ENUM('open', 'actioned', 'dismissed'), allowNull: false, defaultValue: 'open' },
    created_at: createdAt()
  },
  { indexes: [{ unique: true, fields: ['post_id', 'reporter_hash'] }, { fields: ['post_id'] }] }
)

// ---------------- Group C (rest): issue votes, history, responses, notifications ----------------
export const ClusterVote = sequelize.define('cluster_votes', {
  cluster_id: {
    type: DataTypes.UUID,
    primaryKey: true,
    references: { model: 'clusters', key: 'id' },
    onDelete: 'CASCADE'
  },
  activity_hash: { type: DataTypes.TEXT, primaryKey: true },
  created_at: createdAt()
})

export const ClusterStatusHistory = sequelize.define(
  'cluster_status_history',
  {
    id: id(),
    cluster_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'clusters', key: 'id' },
      onDelete: 'CASCADE'
    },
    old_status: { type: DataTypes.ENUM(...ISSUE_STATUSES) },
    new_status: { type: DataTypes.ENUM(...ISSUE_STATUSES), allowNull: false },
    note: { type: DataTypes.TEXT },
    changed_by: { type: DataTypes.UUID, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    changed_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  { tableName: 'cluster_status_history', indexes: [{ fields: ['cluster_id', 'changed_at'] }] }
)

export const OfficialResponse = sequelize.define(
  'official_responses',
  {
    id: id(),
    cluster_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'clusters', key: 'id' },
      onDelete: 'CASCADE'
    },
    admin_id: { type: DataTypes.UUID, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    body: { type: DataTypes.TEXT, allowNull: false, validate: { len: [1, 2000] } },
    created_at: createdAt()
  },
  { indexes: [{ fields: ['cluster_id', 'created_at'] }] }
)

export const Notification = sequelize.define(
  'notifications',
  {
    id: id(),
    recipient_hash: { type: DataTypes.TEXT, allowNull: false },
    event_key: { type: DataTypes.TEXT, allowNull: false },
    title: { type: DataTypes.STRING(150), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    link: { type: DataTypes.STRING(200) },
    is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: createdAt()
  },
  {
    indexes: [
      // The same event never notifies the same person twice
      { unique: true, fields: ['recipient_hash', 'event_key'] },
      { fields: ['recipient_hash', 'created_at'] },
      { fields: ['recipient_hash', 'is_read'] }
    ]
  }
)

// ---------------- Group D: polls ----------------
export const Poll = sequelize.define(
  'polls',
  {
    id: id(),
    question: { type: DataTypes.STRING(200), allowNull: false, validate: { len: [5, 200] } },
    poll_type: { type: DataTypes.ENUM('single', 'multiple'), allowNull: false, defaultValue: 'single' },
    target_type: {
      type: DataTypes.ENUM('campus', 'department', 'course', 'facility'),
      allowNull: false,
      defaultValue: 'campus'
    },
    target_id: { type: DataTypes.TEXT },
    show_live: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    status: { type: DataTypes.ENUM('upcoming', 'open', 'closed'), allowNull: false, defaultValue: 'open' },
    opens_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    closes_at: { type: DataTypes.DATE, allowNull: false },
    created_by: { type: DataTypes.UUID, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: createdAt()
  },
  {
    indexes: [{ fields: ['status', 'closes_at'] }, { fields: ['closes_at'] }],
    validate: {
      // A campus poll has no target id, every other poll needs one
           // (Partial updates, such as changing only the status, skip these checks.)
      targetMatchesType() {
        if (this.target_type === undefined) return
        const campus = this.target_type === 'campus'
        if (campus && this.target_id) throw new Error('A campus poll has no target id.')
        if (!campus && !this.target_id) throw new Error('This poll needs a target id.')
      },
      closesAfterOpens() {
        if (!this.closes_at || !this.opens_at) return
        if (new Date(this.closes_at) <= new Date(this.opens_at)) throw new Error('closes_at must be after opens_at.')
      }
    }
  }
)

export const PollOption = sequelize.define(
  'poll_options',
  {
    id: id(),
    poll_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'polls', key: 'id' },
      onDelete: 'CASCADE'
    },
    option_text: { type: DataTypes.STRING(100), allowNull: false },
    position: { type: DataTypes.SMALLINT, allowNull: false, validate: { min: 0, max: 5 } }
  },
  { indexes: [{ unique: true, fields: ['poll_id', 'position'] }] }
)

export const PollVote = sequelize.define(
  'poll_votes',
  {
    id: id(),
    poll_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'polls', key: 'id' },
      onDelete: 'CASCADE'
    },
    voter_hash: { type: DataTypes.TEXT, allowNull: false },
    voter_department_id: {
      type: DataTypes.UUID,
      references: { model: 'departments', key: 'id' },
      onDelete: 'SET NULL'
    },
    created_at: createdAt()
  },
  // One vote per person per poll. This also stops a second vote from two requests at the same moment.
  { indexes: [{ unique: true, name: 'poll_votes_one_per_person', fields: ['poll_id', 'voter_hash'] }] }
)

export const PollVoteOption = sequelize.define(
  'poll_vote_options',
  {
    vote_id: {
      type: DataTypes.UUID,
      primaryKey: true,
      references: { model: 'poll_votes', key: 'id' },
      onDelete: 'CASCADE'
    },
    option_id: {
      type: DataTypes.UUID,
      primaryKey: true,
      references: { model: 'poll_options', key: 'id' },
      onDelete: 'CASCADE'
    }
  },
  { indexes: [{ fields: ['option_id'] }] }
)

// ---------------- Group E: audit ----------------
export const AuditLog = sequelize.define(
  'audit_logs',
  {
    id: id(),
    actor_id: { type: DataTypes.UUID, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    action: { type: DataTypes.STRING(30), allowNull: false },
    entity_type: { type: DataTypes.ENUM('post', 'issue', 'poll', 'user'), allowNull: false },
    entity_id: { type: DataTypes.UUID },
    details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
    created_at: createdAt()
  },
  { indexes: [{ fields: [{ name: 'created_at', order: 'DESC' }, { name: 'id', order: 'DESC' }] }, { fields: ['entity_type', 'created_at'] }] }
)

// ---------------------------------------------------------------
// Relationships (they also give the joins used by include: [...] in the routes)
// constraints: false on the plain belongsTo links, because the foreign keys are already declared above
// with their ON DELETE rules.
// ---------------------------------------------------------------
const link = { constraints: false }

User.belongsTo(Department, { foreignKey: 'department_id', as: 'department', ...link })
Department.hasMany(User, { foreignKey: 'department_id', ...link })
Building.belongsTo(Department, { foreignKey: 'department_id', as: 'department', ...link })
Department.hasMany(Building, { foreignKey: 'department_id', ...link })

User.hasMany(OtpCode, { foreignKey: 'user_id', as: 'otp_codes', ...link })
OtpCode.belongsTo(User, { foreignKey: 'user_id', as: 'user', ...link })

Post.belongsTo(Building, { foreignKey: 'building_id', as: 'building', ...link })
Building.hasMany(Post, { foreignKey: 'building_id', as: 'posts', ...link })
Post.belongsTo(Department, { foreignKey: 'department_id', as: 'department', ...link })
Post.belongsTo(Cluster, { foreignKey: 'cluster_id', as: 'cluster', ...link })
Cluster.hasMany(Post, { foreignKey: 'cluster_id', as: 'posts', ...link })
Post.hasMany(PostVote, { foreignKey: 'post_id', as: 'votes', ...link })
Post.hasMany(PostReport, { foreignKey: 'post_id', as: 'reports', ...link })
PostReport.belongsTo(Post, { foreignKey: 'post_id', as: 'post', ...link })
PostVote.belongsTo(Post, { foreignKey: 'post_id', as: 'post', ...link })
Cluster.belongsTo(Building, { foreignKey: 'building_id', as: 'building', ...link })
Cluster.belongsTo(Department, { foreignKey: 'department_id', as: 'department', ...link })
Cluster.hasMany(ClusterVote, { foreignKey: 'cluster_id', as: 'votes', ...link })
Cluster.hasMany(ClusterStatusHistory, { foreignKey: 'cluster_id', as: 'history', ...link })
Cluster.hasMany(OfficialResponse, { foreignKey: 'cluster_id', as: 'responses', ...link })
OfficialResponse.belongsTo(Cluster, { foreignKey: 'cluster_id', as: 'cluster', ...link })
ClusterVote.belongsTo(Cluster, { foreignKey: 'cluster_id', as: 'cluster', ...link })
Poll.hasMany(PollOption, { foreignKey: 'poll_id', as: 'options', ...link })
PollOption.belongsTo(Poll, { foreignKey: 'poll_id', as: 'poll', ...link })
Poll.hasMany(PollVote, { foreignKey: 'poll_id', as: 'votes', ...link })
PollVote.belongsTo(Poll, { foreignKey: 'poll_id', as: 'poll', ...link })
PollVote.belongsTo(Department, { foreignKey: 'voter_department_id', as: 'department', ...link })
PollVote.hasMany(PollVoteOption, { foreignKey: 'vote_id', as: 'chosen', ...link })
PollVoteOption.belongsTo(PollVote, { foreignKey: 'vote_id', as: 'vote', ...link })
PollVoteOption.belongsTo(PollOption, { foreignKey: 'option_id', as: 'option', ...link })
PollOption.hasMany(PollVoteOption, { foreignKey: 'option_id', as: 'chosen_by', ...link })

AuditLog.belongsTo(User, { foreignKey: 'actor_id', as: 'actor', ...link })

export { sequelize }