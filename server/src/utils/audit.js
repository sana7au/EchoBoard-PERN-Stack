// Writes one row to audit_logs (FR21). Pass the transaction client so the audit row and the action
// are saved together or not at all.
//
// Never put an author hash, a user id of a post author or any other identity in details.
// details is for safe context only: the target, the category, the staff member's reason.
export async function writeAudit(db, { actorId, action, entityType, entityId = null, details = {} }) {
  await db.query(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorId, action, entityType, entityId, JSON.stringify(details)]
  )
}