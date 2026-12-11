import { Op } from 'sequelize'
import { Cluster, ClusterStatusHistory, ClusterVote, Notification, OfficialResponse, Post } from '../db/models.js'
import { activityHash, authorHash } from './hmac.js'

// Notifications (H28, FR22).
//
// A person follows an issue when they said me too on it (stored under their activity hash) OR when one of their
// posts is in it (stored under their author hash). Those two hashes are different on purpose (plan Section 8.1),
// and nothing may ever store them side by side. So notifications are NOT written when an admin acts. They are
// created when the person asks (the bell refresh or the list): the token gives their user id, so the server can work
// out BOTH hashes for that one request, find the issues they follow, and create what is missing under their
// ACTIVITY hash. The author hash is only used inside the lookup and is never saved.
//
// What counts: a status change made by staff (old status is not NULL, so the "created" and "split" rows are left out)
// or an official response, after the person started following, within the last 30 days, and not made by the
// person themselves. (recipient_hash, event_key) is unique, so an event notifies each person exactly once, even
// when several requests run at the same time.

const LOOKBACK_DAYS = 30
const EXCERPT = 120

const STATUS_TEXT = {
  acknowledged: 'was acknowledged by the university.',
  in_progress: 'is now in progress.',
  resolved: 'was marked resolved.'
}

// Creates the notifications this person has not got yet. It never throws: if it fails, the person still gets
// what is already saved, and the next request tries again.
export async function syncNotifications(user) {
  try {
    const recipient = activityHash(user.id)
    const lookback = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000)

    // The issues this person follows, and since when
    const [votes, posts] = await Promise.all([
      ClusterVote.findAll({ attributes: ['cluster_id', 'created_at'], where: { activity_hash: recipient }, raw: true }),
      Post.findAll({
        attributes: ['cluster_id', 'created_at'],
        where: { author_hash: authorHash(user.id), cluster_id: { [Op.ne]: null }, status: 'published' },
        raw: true
      })
    ])

    const since = new Map()

    for (const row of [...votes, ...posts]) {
      const time = new Date(row.created_at).getTime()
      if (!since.has(row.cluster_id) || time < since.get(row.cluster_id)) since.set(row.cluster_id, time)
    }

    if (since.size === 0) return true

    const clusterIds = [...since.keys()]
    const notMine = (column) => ({ [Op.or]: [{ [column]: null }, { [column]: { [Op.ne]: user.id } }] })

    const [clusters, history, responses] = await Promise.all([
      Cluster.findAll({ attributes: ['id', 'title'], where: { id: { [Op.in]: clusterIds } }, raw: true }),
      ClusterStatusHistory.findAll({
        where: {
          cluster_id: { [Op.in]: clusterIds },
          old_status: { [Op.ne]: null },
          changed_at: { [Op.gt]: lookback },
          ...notMine('changed_by')
        },
        raw: true
      }),
      OfficialResponse.findAll({
        where: { cluster_id: { [Op.in]: clusterIds }, created_at: { [Op.gt]: lookback }, ...notMine('admin_id') },
        raw: true
      })
    ])

    const titles = new Map(clusters.map((row) => [row.id, row.title]))
    const rows = []

    for (const entry of history) {
      if (new Date(entry.changed_at).getTime() <= since.get(entry.cluster_id) || !titles.has(entry.cluster_id)) continue

      rows.push({
        recipient_hash: recipient,
        event_key: `status:${entry.id}`,
        title: 'Status update',
        message: `"${titles.get(entry.cluster_id)}" ${STATUS_TEXT[entry.new_status] || 'was reopened.'}`,
        link: `/issues/${entry.cluster_id}`,
        created_at: entry.changed_at
      })
    }

    for (const entry of responses) {
      if (new Date(entry.created_at).getTime() <= since.get(entry.cluster_id) || !titles.has(entry.cluster_id)) continue

      const excerpt = entry.body.slice(0, EXCERPT) + (entry.body.length > EXCERPT ? '...' : '')

      rows.push({
        recipient_hash: recipient,
        event_key: `response:${entry.id}`,
        title: 'Official response',
        message: `Official response on "${titles.get(entry.cluster_id)}": ${excerpt}`,
        link: `/issues/${entry.cluster_id}`,
        created_at: entry.created_at
      })
    }

    // ignoreDuplicates = ON CONFLICT DO NOTHING on (recipient_hash, event_key)
    if (rows.length > 0) await Notification.bulkCreate(rows, { ignoreDuplicates: true })

    return true
  } catch (error) {
    console.error('Notification sync failed:', error.message)
    return false
  }
}

export async function countUnread(recipientHash) {
  return Notification.count({ where: { recipient_hash: recipientHash, is_read: false } })
}