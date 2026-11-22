import pool from '../db/pool.js'
import { activityHash, authorHash } from './hmac.js'

// Notifications (H28, FR22).
//
// A person follows an issue when they said me too on it (stored under their activity hash) OR when one of their
// posts is in it (stored under their author hash). Those two hashes are different on purpose (plan Section 8.1),
// and nothing may ever store them side by side. So notifications are NOT written when an admin acts. They are
// created when the person asks (the bell refresh or the list): the token gives their user id, so the server can work
// out BOTH hashes for that one request, find the issues they follow, and create what is missing under their
// ACTIVITY hash. The author hash is only used inside the query and is never saved.
//
// What counts: a status change made by staff (old status is not NULL, so the "created" and "split" rows are left out)
// or an official response, after the person started following, within the last 30 days, and not made by the
// person themselves. (recipient_hash, event_key) is unique, so an event notifies each person exactly once, even
// when several requests run at the same time.

const LOOKBACK_DAYS = 30

const SYNC_SQL = `
  WITH followed AS (
    SELECT f.cluster_id, MIN(f.since) AS since
    FROM (
      SELECT v.cluster_id, v.created_at AS since
      FROM cluster_votes v
      WHERE v.activity_hash = $1::text
      UNION ALL
      SELECT p.cluster_id, p.created_at AS since
      FROM posts p
      WHERE p.author_hash = $2::text AND p.cluster_id IS NOT NULL AND p.status = 'published'
    ) f
    GROUP BY f.cluster_id
  ),
  events AS (
    SELECT 'status:' || h.id::text AS event_key,
           'Status update' AS title,
           '"' || c.title || '" ' ||
             CASE h.new_status
               WHEN 'acknowledged' THEN 'was acknowledged by the university.'
               WHEN 'in_progress' THEN 'is now in progress.'
               WHEN 'resolved' THEN 'was marked resolved.'
               ELSE 'was reopened.'
             END AS message,
           c.id AS cluster_id,
           h.changed_at AS happened_at
    FROM followed fl
    JOIN clusters c ON c.id = fl.cluster_id
    JOIN cluster_status_history h ON h.cluster_id = c.id
    WHERE h.old_status IS NOT NULL
      AND h.changed_by IS DISTINCT FROM $3::uuid
      AND h.changed_at > fl.since
      AND h.changed_at > NOW() - ($4::int * INTERVAL '1 day')

    UNION ALL

    SELECT 'response:' || r.id::text,
           'Official response',
           'Official response on "' || c.title || '": ' || LEFT(r.body, 120) ||
             CASE WHEN CHAR_LENGTH(r.body) > 120 THEN '...' ELSE '' END,
           c.id,
           r.created_at
    FROM followed fl
    JOIN clusters c ON c.id = fl.cluster_id
    JOIN official_responses r ON r.cluster_id = c.id
    WHERE r.admin_id IS DISTINCT FROM $3::uuid
      AND r.created_at > fl.since
      AND r.created_at > NOW() - ($4::int * INTERVAL '1 day')
  )
  INSERT INTO notifications (recipient_hash, event_key, title, message, link, created_at)
  SELECT $1::text, e.event_key, e.title, e.message, '/issues/' || e.cluster_id::text, e.happened_at
  FROM events e
  ON CONFLICT (recipient_hash, event_key) DO NOTHING`

// Creates the notifications this person has not got yet. It never throws: if it fails, the person still gets
// what is already saved, and the next request tries again.
export async function syncNotifications(db, user) {
  try {
    await db.query(SYNC_SQL, [activityHash(user.id), authorHash(user.id), user.id, LOOKBACK_DAYS])
    return true
  } catch (error) {
    console.error('Notification sync failed:', error.message)
    return false
  }
}

export async function countUnread(db, recipientHash) {
  const result = await db.query(
    'SELECT COUNT(*)::int AS unread FROM notifications WHERE recipient_hash = $1 AND is_read = FALSE',
    [recipientHash]
  )

  return result.rows[0].unread
}

// Used by the check script and by account deletion later
export { pool }