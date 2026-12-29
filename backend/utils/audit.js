const AuditLog = require('../models/AuditLog');

async function logAudit({ actor, actorRole, action, entityType, entityId = '', details = {} }) {
  try {
    await AuditLog.create({
      actor: actor || null,
      actorRole: actorRole || 'SYSTEM',
      action,
      entityType,
      entityId: String(entityId || ''),
      details,
    });
  } catch (err) {
    console.warn('[Audit] Failed to record log:', err.message);
  }
}

module.exports = { logAudit };
