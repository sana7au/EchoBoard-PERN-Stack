import { AuditLog } from '../db/models.js'

// Writes one row to audit_logs (FR21). Pass the transaction so the audit row and the action
// are saved together or not at all.
//
// Never put an author hash, a user id of a post author or any other identity in details.
// details is for safe context only: the target, the category, the staff member's reason.
export async function writeAudit(transaction, { actorId, action, entityType, entityId = null, details = {} }) {
  await AuditLog.create(
    { actor_id: actorId, action, entity_type: entityType, entity_id: entityId, details },
    { transaction }
  )
}