'use strict';

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorEmail: { type: String, default: null },
    action: { type: String, required: true, index: true },
    targetType: { type: String, default: null },
    targetId: { type: String, default: null },
    summary: { type: String, required: true },
    ip: { type: String, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      versionKey: false,
      transform(doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

async function recordAudit({ actor, action, targetType = null, targetId = null, summary, ip = null }) {
  try {
    await AuditLog.create({
      actorId: actor?._id || null,
      actorEmail: actor?.email || null,
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      summary,
      ip,
    });
  } catch (err) {
    console.error('[AUDIT_LOG_ERROR]', err.message);
  }
}

AuditLog.record = recordAudit;

module.exports = AuditLog;
